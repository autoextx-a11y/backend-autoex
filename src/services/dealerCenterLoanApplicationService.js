'use strict';

/**
 * DealerCenter Prospect API v2.0 (March 2026)
 *
 * Sends credit applications directly to DealerCenter as XML.
 * Applicant information is processed in memory only: this module does not
 * write applicant data to the AutoEx database or include it in logs.
 */

const DEFAULT_TEST_ENDPOINT =
  'https://app-int0.dealercenter.net/api-gateway/crm-externalintegration/LeadManagement/post-xml';
const DEFAULT_PRODUCTION_ENDPOINT =
  'https://app.dealercenter.net/api-gateway/crm-externalintegration/LeadManagement/post-xml';

const EMPLOYMENT_STATUSES = new Set([
  'EmployedFullTime',
  'EmployedPartTime',
  'TemporarySeasonal',
  'ActiveMilitary',
  'SSIRetired',
  'SelfEmployed',
  'Unemployed',
  'Other',
]);

const INCOME_TYPES = new Set([
  'W2',
  'FixedIncome',
  'SelfEmployed',
  'CashIncome',
  'TurboPass',
  'Military',
  'SelfEmployedBusiness',
]);

const ADDRESS_TYPES = new Set([
  'Rent',
  'Own',
  'Other',
  'Mortgage',
  'Family',
  'Military',
]);

const GUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function makeError(message, code, extra = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, extra);
  return error;
}

function clean(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function xmlEscape(value) {
  return clean(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function element(name, value) {
  const text = clean(value);
  return text ? `<${name}>${xmlEscape(text)}</${name}>` : '';
}

function elements(object, names) {
  return names.map((name) => element(name, object && object[name])).join('');
}

function formatUsDate(value, fieldName) {
  const input = clean(value);
  if (!input) return '';

  let year;
  let month;
  let day;
  let match = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    match = input.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) {
      throw makeError(
        `${fieldName} must be a valid date in YYYY-MM-DD or MM/DD/YYYY format.`,
        'INVALID_REQUEST'
      );
    }
    month = Number(match[1]);
    day = Number(match[2]);
    year = Number(match[3]);
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw makeError(`${fieldName} is not a valid date.`, 'INVALID_REQUEST');
  }

  return `${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}/${year}`;
}

function formatIsoDate(value, fieldName) {
  const input = clean(value);
  if (!input) return '';

  let year;
  let month;
  let day;
  let match = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    match = input.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) {
      throw makeError(
        `${fieldName} must be a valid date in YYYY-MM-DD or MM/DD/YYYY format.`,
        'INVALID_REQUEST'
      );
    }
    month = Number(match[1]);
    day = Number(match[2]);
    year = Number(match[3]);
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw makeError(`${fieldName} is not a valid date.`, 'INVALID_REQUEST');
  }

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function integerDollars(value, fieldName) {
  const input = clean(value);
  if (!input) return '';
  const numeric = Number(input.replace(/[$,\s]/g, ''));
  if (!Number.isFinite(numeric) || numeric < 0) {
    throw makeError(`${fieldName} must be a non-negative dollar amount.`, 'INVALID_REQUEST');
  }
  return String(Math.round(numeric));
}

function phoneDigits(value) {
  let digits = clean(value).replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  return digits.length === 10 ? digits : '';
}

function normalizeAddress(address, prefix) {
  if (!address || typeof address !== 'object') return '';
  const type = clean(address.address_type);
  if (type && !ADDRESS_TYPES.has(type)) {
    throw makeError(`${prefix}.address_type is not a supported DealerCenter value.`, 'INVALID_REQUEST');
  }

  const since = formatIsoDate(address.at_address_since, `${prefix}.at_address_since`);
  return '<current_address>' +
    element('address_type', type) +
    element('at_address_since', since) +
    elements(address, ['street_no', 'street_name', 'city', 'state', 'zip_code']) +
    '</current_address>';
}

function normalizePreviousAddress(address) {
  if (!address || typeof address !== 'object') return '';
  const type = clean(address.address_type);
  if (type && !ADDRESS_TYPES.has(type)) {
    throw makeError('primary.previous_address.address_type is not a supported DealerCenter value.', 'INVALID_REQUEST');
  }
  const hasAddress = ['street_no', 'street_name', 'city', 'state', 'zip_code']
    .some((key) => clean(address[key]));
  if (!hasAddress && !type) return '';
  return '<previous_address>' +
    element('address_type', type) +
    elements(address, ['street_no', 'street_name', 'city', 'state', 'zip_code']) +
    '</previous_address>';
}

function employmentXml(employment, prefix, options = {}) {
  if (!employment || typeof employment !== 'object') return '';

  const status = clean(employment.employment_status);
  const incomeType = clean(employment.income_type);

  if (status && !EMPLOYMENT_STATUSES.has(status)) {
    throw makeError(`${prefix}.employment_status is not a supported DealerCenter value.`, 'INVALID_REQUEST');
  }
  if (incomeType && !INCOME_TYPES.has(incomeType)) {
    throw makeError(`${prefix}.income_type is not a supported DealerCenter value.`, 'INVALID_REQUEST');
  }

  let monthlyGrossInput = employment.monthly_gross;
  if (monthlyGrossInput === undefined || monthlyGrossInput === null || clean(monthlyGrossInput) === '') {
    const gross = clean(employment.gross_income_amount);
    if (gross) {
      const amount = Number(gross.replace(/[$,\\s]/g, ''));
      if (!Number.isFinite(amount) || amount < 0) {
        throw makeError(`${prefix}.gross_income_amount must be a non-negative amount.`, 'INVALID_REQUEST');
      }
      const interval = clean(employment.income_interval).toLowerCase();
      const monthly = interval === 'weekly'
        ? (amount * 52) / 12
        : interval === 'biweekly'
          ? (amount * 26) / 12
          : interval === 'yearly' || interval === 'annually'
            ? amount / 12
            : interval === 'semi-monthly'
              ? amount * 2
              : amount;
      monthlyGrossInput = String(Math.round(monthly));
    }
  }
  const monthlyGross = integerDollars(monthlyGrossInput, `${prefix}.monthly_gross`);

  let xml = elements({
    ...employment,
    monthly_gross: monthlyGross,
  }, [
    'employed_by',
    'work_phone',
    'job_title',
    'monthly_gross',
    'employment_status',
    'income_type',
  ]);

  const employedSince = formatIsoDate(
    employment.employed_since,
    `${prefix}.employed_since`
  );
  xml += element('employed_since', employedSince);

  if (options.includeAddress && employment.emp_address && typeof employment.emp_address === 'object') {
    xml += '<emp_address>' +
      elements(employment.emp_address, ['street_name', 'city', 'state', 'zip_code']) +
      '</emp_address>';
  }

  return xml;
}

function applicantXml(applicant, prefix, options = {}) {
  if (!applicant || typeof applicant !== 'object') {
    throw makeError(`${prefix} applicant information is required.`, 'INVALID_REQUEST');
  }

  const dob = formatUsDate(applicant.dob, `${prefix}.dob`);
  const issueDate = formatUsDate(
    applicant.drivers_license_issue_date,
    `${prefix}.drivers_license_issue_date`
  );
  const expiryDate = formatUsDate(
    applicant.drivers_license_exp_date,
    `${prefix}.drivers_license_exp_date`
  );

  const applicantFields = {
    ...applicant,
    dob,
    drivers_license_issue_date: issueDate,
    drivers_license_exp_date: expiryDate,
    home_phone: phoneDigits(applicant.home_phone),
    mobile_phone: phoneDigits(applicant.mobile_phone),
  };

  let xml = elements(applicantFields, [
    'first_name',
    'middle_name',
    'last_name',
    'ssn',
    'dob',
    'email_address',
    'home_phone',
    'mobile_phone',
    'drivers_license_id_number',
    'drivers_license_state',
    'drivers_license_exp_date',
    'drivers_license_issue_date',
  ]);

  const currentAddress = applicant.current_address && typeof applicant.current_address === 'object'
    ? {
        ...applicant.current_address,
        // The existing AutoEx form stores residence ownership at applicant
        // level; v2.0 expects it inside current_address/address_type.
        address_type: applicant.current_address.address_type || applicant.residence_owned_by,
      }
    : applicant.current_address;
  xml += normalizeAddress(currentAddress, `${prefix}.current_address`);

  // These duration fields are supported alternatives when at_address_since
  // is not supplied. They are applicant-level tags in the API specification.
  if (!clean(applicant.current_address && applicant.current_address.at_address_since)) {
    xml += elements(applicant, ['years_at_address', 'months_at_address']);
  }

  xml += element(
    'current_residence_monthly_cost',
    integerDollars(applicant.current_residence_monthly_cost, `${prefix}.current_residence_monthly_cost`)
  );

  if (!options.coApplicant) {
    xml += normalizePreviousAddress(applicant.previous_address);
    if (applicant.previous_address) {
      xml += elements(applicant, ['years_at_prev_address', 'months_at_prev_address']);
    }
  }

  const currentEmployment = applicant.current_employment_data;
  if (currentEmployment && typeof currentEmployment === 'object') {
    xml += '<current_employment_data>' +
      employmentXml(currentEmployment, `${prefix}.current_employment_data`, {
        includeAddress: true,
      }) +
      '</current_employment_data>';
  }

  if (!options.coApplicant) {
    const previousEmployment = applicant.previous_employment_data;
    if (previousEmployment && typeof previousEmployment === 'object') {
      // The v2.0 guide documents these previous-employment fields.
      xml += '<previous_employment_data>' +
        employmentXml(previousEmployment, `${prefix}.previous_employment_data`, {
          includeAddress: true,
        }) +
        '</previous_employment_data>';
    }

    xml += element(
      'other_income_amount',
      integerDollars(applicant.other_income_amount, `${prefix}.other_income_amount`)
    );
    xml += element('other_income_source', applicant.other_income_source);
  }

  return xml;
}

function hasApplicantData(applicant) {
  if (!applicant || typeof applicant !== 'object') return false;
  return Object.values(applicant).some((value) => {
    if (value && typeof value === 'object') {
      return Object.values(value).some((nested) => clean(nested));
    }
    return clean(value) !== '';
  });
}

function getConfig() {
  const endpoint = clean(process.env.DEALER_CENTER_API_URL) || DEFAULT_TEST_ENDPOINT;
  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw makeError('DEALER_CENTER_API_URL is not a valid URL.', 'CONFIGURATION_ERROR');
  }

  if (parsed.protocol !== 'https:') {
    throw makeError('DealerCenter endpoint must use HTTPS.', 'CONFIGURATION_ERROR');
  }

  const token = clean(process.env.DEALER_CENTER_ACCESS_TOKEN);
  if (!token) {
    throw makeError('DealerCenter access token is not configured.', 'CONFIGURATION_ERROR');
  }

  const isTestEndpoint = parsed.hostname === 'app-int0.dealercenter.net';
  const dealerId = isTestEndpoint
    ? 'NOWCOM'
    : clean(process.env.DEALER_CENTER_DEALER_ID);

  if (!dealerId) {
    throw makeError(
      'Production DealerCenter Company ID is not configured. Set DEALER_CENTER_DEALER_ID after DealerCenter confirms it.',
      'CONFIGURATION_ERROR'
    );
  }

  return {
    endpoint: parsed.toString(),
    token,
    dealerId,
    source: (clean(process.env.DEALER_CENTER_SOURCE) || 'AutoEx').slice(0, 100),
    timeoutMs: Math.max(1000, Math.min(
      Number(process.env.DEALER_CENTER_TIMEOUT_MS) || 30000,
      120000
    )),
  };
}

function buildDealerCenterXml(payload, config = getConfig(), trustedCar = null) {
  if (!payload || typeof payload !== 'object') {
    throw makeError('Loan application payload is required.', 'INVALID_REQUEST');
  }

  const primaryInput = payload.primary || payload.primary_applicant_data || {};
  const preferences = payload.autoex_preferences || {};
  // The current AutoEx form stores the primary driver's license issue date
  // under autoex_preferences. Map it to the documented v2.0 applicant tag.
  const primary = {
    ...primaryInput,
    drivers_license_issue_date:
      clean(primaryInput.drivers_license_issue_date) || clean(preferences.license_issue_date),
  };
  const coApplicant =
    payload.first_coapplicant ||
    payload.firstCoApplicant ||
    payload.first_coapplicant_data ||
    null;
  const vehicle = payload.vehicle || {};
  // Vehicle identity/details come from the server-side inventory lookup, never
  // from client-supplied make/model/stock data.
  const selected = trustedCar
    ? {
        stock_number: trustedCar.stockNumber,
        model_year: trustedCar.year,
        manufacturer: trustedCar.make,
        model: trustedCar.model,
        style: trustedCar.trim || trustedCar.bodyStyle || '',
      }
    : (vehicle.selected_from_inventory || vehicle);

  const firstName = clean(primary.first_name);
  const lastName = clean(primary.last_name);
  const hasContact = Boolean(
    clean(primary.home_phone) ||
    clean(primary.mobile_phone) ||
    clean(primary.email_address)
  );

  if ((!firstName && !lastName) || (!firstName && !hasContact) || (!lastName && !hasContact)) {
    throw makeError(
      'Provide the applicant first name and last name, or one name plus a phone number or email address.',
      'INVALID_REQUEST'
    );
  }

  let applicationData =
    `<primary_applicant_data>${applicantXml(primary, 'primary')}</primary_applicant_data>`;

  if (hasApplicantData(coApplicant)) {
    applicationData +=
      `<first_coapplicant_data>${applicantXml(coApplicant, 'first_coapplicant', {
        coApplicant: true,
      })}</first_coapplicant_data>`;
  }

  const stockNumber = clean(selected.stock_number);
  if (stockNumber) {
    applicationData += '<vehicle><selected_from_inventory>' +
      elements(selected, ['stock_number', 'model_year', 'manufacturer', 'model', 'style']) +
      '</selected_from_inventory>' +
      element('down_payment_amount', integerDollars(
        vehicle.down_payment_amount,
        'vehicle.down_payment_amount'
      )) +
      '</vehicle>';
  } else if (clean(vehicle.down_payment_amount)) {
    applicationData += '<vehicle>' +
      element('down_payment_amount', integerDollars(
        vehicle.down_payment_amount,
        'vehicle.down_payment_amount'
      )) +
      '</vehicle>';
  }

  const comments = clean(payload.comments);
  if (comments) applicationData += element('comments', comments.slice(0, 1000));

  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<ac_application>' +
      '<dealer>' + element('dealercenter_dealer_id', config.dealerId) + '</dealer>' +
      '<application_info>' + element('source', config.source) + '</application_info>' +
      '<application_data>' + applicationData + '</application_data>' +
    '</ac_application>';
}

function extractProspectGuid(responseText) {
  const text = clean(responseText);
  if (GUID.test(text)) return text;

  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === 'string' && GUID.test(parsed.trim())) return parsed.trim();

    const visit = (value, depth = 0) => {
      if (!value || typeof value !== 'object' || depth > 6) return null;
      if (Array.isArray(value)) {
        for (const item of value) {
          const found = visit(item, depth + 1);
          if (found) return found;
        }
        return null;
      }
      for (const [key, child] of Object.entries(value)) {
        if (/^(prospectid|prospect_id|prospectguid|prospect_guid|guid|id)$/i.test(key) &&
            typeof child === 'string' && GUID.test(child.trim())) {
          return child.trim();
        }
      }
      for (const child of Object.values(value)) {
        const found = visit(child, depth + 1);
        if (found) return found;
      }
      return null;
    };

    return visit(parsed);
  } catch {
    return null;
  }
}

async function postXmlToDealerCenter(xml, config = getConfig()) {
  let response;
  let responseText;

  try {
    response = await fetch(config.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/xml',
        Accept: 'text/plain, application/json, */*',
        access_token: config.token,
      },
      body: xml,
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    responseText = await response.text();
  } catch (cause) {
    // A network timeout/reset may occur after DealerCenter created the prospect.
    throw makeError(
      'DealerCenter did not return a verifiable response. Check DealerCenter before retrying this application.',
      'SUBMISSION_UNKNOWN',
      { cause }
    );
  }

  if (!response.ok) {
    // Do not include or log the response body: it may contain applicant data.
    throw makeError(
      `DealerCenter rejected the application (HTTP ${response.status}).`,
      'DEALER_CENTER_REJECTED',
      { status: response.status }
    );
  }

  const prospectId = extractProspectGuid(responseText);
  if (!prospectId) {
    throw makeError(
      'DealerCenter returned a successful HTTP response, but the prospect GUID could not be verified. Check DealerCenter before retrying.',
      'SUBMISSION_UNKNOWN',
      { status: response.status }
    );
  }

  return { prospectId };
}

async function submitLoanApplication(payload, trustedCar = null) {
  const config = getConfig();
  const xml = buildDealerCenterXml(payload, config, trustedCar);
  const result = await postXmlToDealerCenter(xml, config);
  return {
    success: true,
    prospectId: result.prospectId,
  };
}

module.exports = {
  buildDealerCenterXml,
  postXmlToDealerCenter,
  submitLoanApplication,
  getConfig,
  EMPLOYMENT_STATUSES,
  INCOME_TYPES,
};
