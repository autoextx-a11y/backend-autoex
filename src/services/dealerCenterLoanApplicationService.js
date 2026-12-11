'use strict';

const DEFAULT_ENDPOINT = 'https://betaservices.dealercenter.net/LeadXmlService.svc/json/PostXmlV2';

function value(obj, key) {
  const v = obj && obj[key] !== undefined && obj[key] !== null ? String(obj[key]).trim() : '';
  return v;
}

function xmlEscape(input) {
  return String(input ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function tag(name, input) {
  const v = input === undefined || input === null ? '' : String(input).trim();
  return `<${name}>${xmlEscape(v)}</${name}>`;
}

function fields(obj, names) {
  return names.map((name) => tag(name, value(obj, name))).join('');
}

function addressXml(address) {
  if (!address || typeof address !== 'object') return '';
  const names = ['street_no', 'street_name', 'apt_no', 'city', 'state', 'zip_code'];
  if (!names.some((n) => value(address, n))) return '';
  return `<current_address>${fields(address, names)}</current_address>`;
}

function employmentXml(employment, includeStatus = true, includeAddress = false) {
  if (!employment || typeof employment !== 'object') return '';
  const names = [
    ...(includeStatus ? ['employment_status'] : []), 'employed_by', 'work_phone',
    'years_employed', 'months_employed', 'job_title', 'monthly_gross',
    'supervisor_name', 'supervisor_phone'
  ];
  let xml = fields(employment, names);
  const a = employment.emp_address;
  if (includeAddress && a && typeof a === 'object' && Object.values(a).some((v) => String(v ?? '').trim())) {
    xml += `<emp_address>${fields(a, ['street_name', 'suite_no', 'city', 'state', 'zip_code'])}</emp_address>`;
  }
  return xml;
}

function monthlyGross(employment) {
  const amount = Number(value(employment, 'gross_income_amount'));
  if (!Number.isFinite(amount) || amount <= 0) return value(employment, 'monthly_gross');
  const interval = value(employment, 'income_interval').toLowerCase();
  const monthly = interval === 'weekly' ? amount * 52 / 12
    : interval === 'biweekly' ? amount * 26 / 12
      : interval === 'yearly' ? amount / 12
        : amount;
  return String(Math.round(monthly));
}

function applicantXml(applicant, { coApplicant = false } = {}) {
  if (!applicant || typeof applicant !== 'object') return '';
  const rootFields = [
    'first_name', 'middle_name', 'last_name', 'ssn', 'dob', 'email_address',
    'home_phone', 'mobile_phone', 'other_phone', 'drivers_license_id_number',
    'drivers_license_state', 'drivers_license_exp_date'
  ];
  let xml = fields(applicant, rootFields);
  const address = applicant.current_address;
  if (address && typeof address === 'object') {
    const addressNames = ['street_no', 'street_name', 'apt_no', 'city', 'state', 'zip_code'];
    if (addressNames.some((n) => value(address, n))) {
      xml += `<current_address>${fields(address, addressNames)}</current_address>`;
    }
  }
  xml += fields(applicant, [
    'years_at_address', 'months_at_address', 'residence_owned_by',
    'landlord_mortgage_co_name', 'landlord_phone', 'current_residence_monthly_cost'
  ]);
  const previous = applicant.previous_address;
  if (previous && typeof previous === 'object' && Object.values(previous).some((v) => String(v ?? '').trim())) {
    xml += `<previous_address>${fields(previous, ['street_no', 'street_name', 'apt_no', 'city', 'state', 'zip_code'])}</previous_address>`;
  }
  xml += fields(applicant, ['years_at_prev_address', 'months_at_prev_address']);

  const current = applicant.current_employment_data || {};
  const monthly = monthlyGross(current);
  const currentForXml = { ...current, monthly_gross: monthly };
  if (Object.values(current).some((v) => String(v ?? '').trim()) || Object.values(current.emp_address || {}).some((v) => String(v ?? '').trim())) {
    xml += `<current_employment_data>${employmentXml(currentForXml, true, !coApplicant)}</current_employment_data>`;
  }
  const previousEmployment = applicant.previous_employment_data;
  if (!coApplicant && previousEmployment && typeof previousEmployment === 'object' && Object.values(previousEmployment).some((v) => String(v ?? '').trim())) {
    xml += `<previous_employment_data>${employmentXml(previousEmployment, false, true)}</previous_employment_data>`;
  }
  if (!coApplicant) {
    xml += fields(applicant, [
      'other_income_amount', 'other_income_source', 'other_income_phone',
      'checking_bank_name', 'savings_bank_name', 'direct_deposit_bank_name',
      'nearest_living_relative_name', 'nearest_living_relative_address',
      'nearest_living_relative_city', 'nearest_living_relative_state',
      'nearest_living_relative_zip', 'nearest_living_relative_phone'
    ]);
  }
  return xml;
}

function buildApplicationXml(payload) {
  const primary = payload.primary || {};
  const vehicle = payload.vehicle || {};
  const selected = vehicle.selected_from_inventory || {};
  const co1 = payload.first_coapplicant || payload.firstCoApplicant || {};
  const co2 = payload.second_coapplicant || payload.secondCoApplicant || {};
  const appId = value(payload, 'submissionId') || require('crypto').randomUUID();
  const submittedAt = new Date().toISOString();
  const partnerId = process.env.DEALER_CENTER_PARTNER_DEALER_ID;
  const dealershipName = process.env.DEALER_CENTER_DEALERSHIP_NAME;
  const dealerCenterId = process.env.DEALER_CENTER_DEALER_ID;
  if (!partnerId || !dealershipName || !dealerCenterId) {
    const error = new Error('Dealer Center dealer configuration is incomplete.');
    error.code = 'CONFIGURATION_ERROR';
    throw error;
  }

  let applicationInfo = tag('id', appId) + tag('submit_datetime', submittedAt);
  if (process.env.DEALER_CENTER_SOURCE) applicationInfo += tag('source', process.env.DEALER_CENTER_SOURCE);
  if (process.env.DEALER_CENTER_LINK_ID) applicationInfo += tag('linkID', process.env.DEALER_CENTER_LINK_ID);

  let appData = `<primary_applicant_data>${applicantXml(primary)}</primary_applicant_data>`;
  if (co1 && value(co1, 'first_name')) appData += `<first_coapplicant_data>${applicantXml(co1, { coApplicant: true })}</first_coapplicant_data>`;
  if (co2 && value(co2, 'first_name')) appData += `<second_coapplicant_data>${applicantXml(co2, { coApplicant: true })}</second_coapplicant_data>`;

  appData += '<vehicle><selected_from_inventory>' + fields(selected, [
    'ac_vehicle_id', 'stock_number', 'model_year', 'manufacturer', 'model', 'style'
  ]) + '</selected_from_inventory>';
  appData += fields(vehicle, ['down_payment_amount', 'vehicle_interested_in', 'trade_in_description', 'trade_in_payoff']);
  appData += '</vehicle>';
  if (value(payload, 'comments')) appData += tag('comments', value(payload, 'comments'));

  return `<?xml version="1.0" encoding="UTF-8"?><ac_application><dealer>${tag('partner_dealer_id', partnerId)}${tag('dealership_name', dealershipName)}${tag('dealercenter_dealer_id', dealerCenterId)}</dealer><application_info>${applicationInfo}</application_info><application_data>${appData}</application_data></ac_application>`;
}

function extractGuid(body) {
  const text = String(body ?? '').trim();
  const match = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
  if (match) return match[0];
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === 'string') return extractGuid(parsed);
    for (const key of ['prospectId', 'ProspectId', 'id', 'Id', 'guid', 'Guid']) {
      if (parsed && parsed[key]) {
        const nested = extractGuid(parsed[key]);
        if (nested) return nested;
      }
    }
  } catch { /* response may be a bare GUID or plain text */ }
  return null;
}

async function submitToDealerCenter(xml) {
  const endpoint = process.env.DEALER_CENTER_API_URL || DEFAULT_ENDPOINT;
  const token = process.env.DEALER_CENTER_ACCESS_TOKEN;
  if (!token) {
    const error = new Error('Dealer Center access token is not configured.');
    error.code = 'CONFIGURATION_ERROR';
    throw error;
  }

  let response;
  let responseText = '';
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/xml', Accept: 'text/plain, application/json, */*', access_token: token },
      body: xml,
      signal: AbortSignal.timeout(Number(process.env.DEALER_CENTER_TIMEOUT_MS || 30000)),
    });
    responseText = await response.text();
  } catch (cause) {
    const error = new Error('Dealer Center response could not be confirmed. Do not submit the same application again until Dealer Center is checked.');
    error.code = 'SUBMISSION_UNKNOWN';
    error.cause = cause;
    throw error;
  }

  if (!response.ok) {
    // Do not return or log Dealer Center's raw response; it may contain submitted data.
    const error = new Error(`Dealer Center rejected the application (HTTP ${response.status}).`);
    error.code = 'DEALER_CENTER_REJECTED';
    error.status = response.status;
    throw error;
  }

  const prospectId = extractGuid(responseText);
  if (!prospectId) {
    const error = new Error('Dealer Center responded, but its prospect ID could not be verified. Check Dealer Center before trying again.');
    error.code = 'SUBMISSION_UNKNOWN';
    throw error;
  }
  return { prospectId };
}

module.exports = { buildApplicationXml, submitToDealerCenter };
