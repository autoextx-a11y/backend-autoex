
'use strict';

const crypto = require('crypto');

const DEFAULT_ENDPOINT =
  'https://betaservices.dealercenter.net/LeadXmlService.svc/json/PostXmlV2';

const SERVICE_NAME = 'DealerCenter';

const GUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const GUID_FIELD_NAMES = new Set([
  'prospectid',
  'prospect_id',
  'prospectguid',
  'prospect_guid',
  'guid',
  'id',
]);

function createDiagnosticId() {
  return crypto.randomUUID();
}

function logDiagnostic(event, details = {}) {
  // Only safe technical metadata is permitted here.
  // Never pass XML, applicant values, tokens, or raw response bodies.
  const entry = {
    timestamp: new Date().toISOString(),
    service: SERVICE_NAME,
    event,
    ...details,
  };

  console.info(`[${SERVICE_NAME}] ${JSON.stringify(entry)}`);
}

function value(obj, key) {
  const v =
    obj && obj[key] !== undefined && obj[key] !== null
      ? String(obj[key]).trim()
      : '';

  return v;
}

function xmlEscape(input) {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function tag(name, input) {
  const v =
    input === undefined || input === null
      ? ''
      : String(input).trim();

  return `<${name}>${xmlEscape(v)}</${name}>`;
}

function fields(obj, names) {
  return names
    .map((name) => tag(name, value(obj, name)))
    .join('');
}

function addressXml(address) {
  if (!address || typeof address !== 'object') return '';

  const names = [
    'street_no',
    'street_name',
    'apt_no',
    'city',
    'state',
    'zip_code',
  ];

  if (!names.some((name) => value(address, name))) return '';

  return `<current_address>${fields(address, names)}</current_address>`;
}

function employmentXml(
  employment,
  includeStatus = true,
  includeAddress = false
) {
  if (!employment || typeof employment !== 'object') return '';

  const names = [
    ...(includeStatus ? ['employment_status'] : []),
    'employed_by',
    'work_phone',
    'years_employed',
    'months_employed',
    'job_title',
    'monthly_gross',
    'supervisor_name',
    'supervisor_phone',
  ];

  let xml = fields(employment, names);

  const address = employment.emp_address;

  if (
    includeAddress &&
    address &&
    typeof address === 'object' &&
    Object.values(address).some((v) => String(v ?? '').trim())
  ) {
    xml += `<emp_address>${fields(address, [
      'street_name',
      'suite_no',
      'city',
      'state',
      'zip_code',
    ])}</emp_address>`;
  }

  return xml;
}

function monthlyGross(employment) {
  const amount = Number(value(employment, 'gross_income_amount'));

  if (!Number.isFinite(amount) || amount <= 0) {
    return value(employment, 'monthly_gross');
  }

  const interval = value(employment, 'income_interval').toLowerCase();

  const monthly =
    interval === 'weekly'
      ? (amount * 52) / 12
      : interval === 'biweekly'
        ? (amount * 26) / 12
        : interval === 'yearly'
          ? amount / 12
          : amount;

  return String(Math.round(monthly));
}

function applicantXml(applicant, { coApplicant = false } = {}) {
  if (!applicant || typeof applicant !== 'object') return '';

  const rootFields = [
    'first_name',
    'middle_name',
    'last_name',
    'ssn',
    'dob',
    'email_address',
    'home_phone',
    'mobile_phone',
    'other_phone',
    'drivers_license_id_number',
    'drivers_license_state',
    'drivers_license_exp_date',
  ];

  let xml = fields(applicant, rootFields);

  const address = applicant.current_address;

  if (address && typeof address === 'object') {
    const addressNames = [
      'street_no',
      'street_name',
      'apt_no',
      'city',
      'state',
      'zip_code',
    ];

    if (addressNames.some((name) => value(address, name))) {
      xml += `<current_address>${fields(address, addressNames)}</current_address>`;
    }
  }

  xml += fields(applicant, [
    'years_at_address',
    'months_at_address',
    'residence_owned_by',
    'landlord_mortgage_co_name',
    'landlord_phone',
    'current_residence_monthly_cost',
  ]);

  const previous = applicant.previous_address;

  if (
    previous &&
    typeof previous === 'object' &&
    Object.values(previous).some((v) => String(v ?? '').trim())
  ) {
    xml += `<previous_address>${fields(previous, [
      'street_no',
      'street_name',
      'apt_no',
      'city',
      'state',
      'zip_code',
    ])}</previous_address>`;
  }

  xml += fields(applicant, [
    'years_at_prev_address',
    'months_at_prev_address',
  ]);

  const current = applicant.current_employment_data || {};
  const monthly = monthlyGross(current);

  const currentForXml = {
    ...current,
    monthly_gross: monthly,
  };

  if (
    Object.values(current).some((v) => String(v ?? '').trim()) ||
    Object.values(current.emp_address || {}).some((v) =>
      String(v ?? '').trim()
    )
  ) {
    xml += `<current_employment_data>${employmentXml(
      currentForXml,
      true,
      !coApplicant
    )}</current_employment_data>`;
  }

  const previousEmployment = applicant.previous_employment_data;

  if (
    !coApplicant &&
    previousEmployment &&
    typeof previousEmployment === 'object' &&
    Object.values(previousEmployment).some((v) => String(v ?? '').trim())
  ) {
    xml += `<previous_employment_data>${employmentXml(
      previousEmployment,
      false,
      true
    )}</previous_employment_data>`;
  }

  if (!coApplicant) {
    xml += fields(applicant, [
      'other_income_amount',
      'other_income_source',
      'other_income_phone',
      'checking_bank_name',
      'savings_bank_name',
      'direct_deposit_bank_name',
      'nearest_living_relative_name',
      'nearest_living_relative_address',
      'nearest_living_relative_city',
      'nearest_living_relative_state',
      'nearest_living_relative_zip',
      'nearest_living_relative_phone',
    ]);
  }

  return xml;
}

function buildApplicationXml(payload) {
  const diagnosticId = createDiagnosticId();
  const startedAt = Date.now();

  try {
    logDiagnostic('xml_generation_started', {
      diagnosticId,
    });

    const primary = payload.primary || {};
    const vehicle = payload.vehicle || {};
    const selected = vehicle.selected_from_inventory || {};

    const co1 =
      payload.first_coapplicant ||
      payload.firstCoApplicant ||
      {};

    const co2 =
      payload.second_coapplicant ||
      payload.secondCoApplicant ||
      {};

    const appId =
      value(payload, 'submissionId') ||
      crypto.randomUUID();

    const partnerId =
      process.env.DEALER_CENTER_PARTNER_DEALER_ID;

    const dealershipName =
      process.env.DEALER_CENTER_DEALERSHIP_NAME;

    const dealerCenterId =
      process.env.DEALER_CENTER_DEALER_ID;

    const missingConfiguration = [];

    if (!partnerId) {
      missingConfiguration.push(
        'DEALER_CENTER_PARTNER_DEALER_ID'
      );
    }

    if (!dealershipName) {
      missingConfiguration.push(
        'DEALER_CENTER_DEALERSHIP_NAME'
      );
    }

    if (!dealerCenterId) {
      missingConfiguration.push(
        'DEALER_CENTER_DEALER_ID'
      );
    }

    if (missingConfiguration.length > 0) {
      logDiagnostic('xml_generation_configuration_failed', {
        diagnosticId,
        missingConfiguration,
      });

      const error = new Error(
        'Dealer Center dealer configuration is incomplete.'
      );

      error.code = 'CONFIGURATION_ERROR';
      throw error;
    }

    let applicationInfo =
      tag('id', appId) +
      tag('submit_datetime', new Date().toISOString());

    if (process.env.DEALER_CENTER_SOURCE) {
      applicationInfo += tag(
        'source',
        process.env.DEALER_CENTER_SOURCE
      );
    }

    if (process.env.DEALER_CENTER_LINK_ID) {
      applicationInfo += tag(
        'linkID',
        process.env.DEALER_CENTER_LINK_ID
      );
    }

    let appData =
      `<primary_applicant_data>${applicantXml(primary)}</primary_applicant_data>`;

    const hasFirstCoApplicant = Boolean(
      co1 && value(co1, 'first_name')
    );

    const hasSecondCoApplicant = Boolean(
      co2 && value(co2, 'first_name')
    );

    if (hasFirstCoApplicant) {
      appData +=
        `<first_coapplicant_data>${applicantXml(co1, {
          coApplicant: true,
        })}</first_coapplicant_data>`;
    }

    if (hasSecondCoApplicant) {
      appData +=
        `<second_coapplicant_data>${applicantXml(co2, {
          coApplicant: true,
        })}</second_coapplicant_data>`;
    }

    appData +=
      '<vehicle><selected_from_inventory>' +
      fields(selected, [
        'ac_vehicle_id',
        'stock_number',
        'model_year',
        'manufacturer',
        'model',
        'style',
      ]) +
      '</selected_from_inventory>';

    appData += fields(vehicle, [
      'down_payment_amount',
      'vehicle_interested_in',
      'trade_in_description',
      'trade_in_payoff',
    ]);

    appData += '</vehicle>';

    if (value(payload, 'comments')) {
      appData += tag('comments', value(payload, 'comments'));
    }

    const xml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<ac_application>' +
      '<dealer>' +
      tag('partner_dealer_id', partnerId) +
      tag('dealership_name', dealershipName) +
      tag('dealercenter_dealer_id', dealerCenterId) +
      '</dealer>' +
      `<application_info>${applicationInfo}</application_info>` +
      `<application_data>${appData}</application_data>` +
      '</ac_application>';

    logDiagnostic('xml_generation_succeeded', {
      diagnosticId,
      durationMs: Date.now() - startedAt,
      xmlByteLength: Buffer.byteLength(xml, 'utf8'),
      primaryApplicantSectionPresent: true,
      firstCoApplicantSectionPresent: hasFirstCoApplicant,
      secondCoApplicantSectionPresent: hasSecondCoApplicant,
      vehicleSectionPresent: true,
      commentsSectionPresent: Boolean(value(payload, 'comments')),
    });

    return xml;
  } catch (error) {
    logDiagnostic('xml_generation_failed', {
      diagnosticId,
      durationMs: Date.now() - startedAt,
      errorCode: error.code || 'XML_GENERATION_ERROR',
      errorType: error.name || 'Error',
    });

    throw error;
  }
}

function findGuidInObject(valueToInspect, depth = 0) {
  if (
    depth > 6 ||
    valueToInspect === null ||
    typeof valueToInspect !== 'object'
  ) {
    return null;
  }

  if (Array.isArray(valueToInspect)) {
    for (const item of valueToInspect.slice(0, 20)) {
      const result = findGuidInObject(item, depth + 1);
      if (result) return result;
    }

    return null;
  }

  for (const [key, child] of Object.entries(valueToInspect)) {
    const normalizedKey = key
      .replace(/[^a-zA-Z0-9_]/g, '')
      .toLowerCase();

    if (
      GUID_FIELD_NAMES.has(normalizedKey) &&
      typeof child === 'string' &&
      GUID_PATTERN.test(child.trim())
    ) {
      return {
        prospectId: child.trim(),
        matchedField: key,
      };
    }
  }

  for (const child of Object.values(valueToInspect)) {
    if (child && typeof child === 'object') {
      const result = findGuidInObject(child, depth + 1);
      if (result) return result;
    }
  }

  return null;
}

function extractGuid(body) {
  const responseText = String(body ?? '').trim();

  if (!responseText) {
    return {
      prospectId: null,
      matchedField: null,
      responseFormat: 'empty',
    };
  }

  if (GUID_PATTERN.test(responseText)) {
    return {
      prospectId: responseText,
      matchedField: 'bare_guid',
      responseFormat: 'plain_guid',
    };
  }

  try {
    const parsed = JSON.parse(responseText);

    if (
      typeof parsed === 'string' &&
      GUID_PATTERN.test(parsed.trim())
    ) {
      return {
        prospectId: parsed.trim(),
        matchedField: 'json_string',
        responseFormat: 'json',
      };
    }

    const result = findGuidInObject(parsed);

    return {
      prospectId: result ? result.prospectId : null,
      matchedField: result ? result.matchedField : null,
      responseFormat: 'json',
    };
  } catch {
    return {
      prospectId: null,
      matchedField: null,
      responseFormat: 'non_json_text',
    };
  }
}

function getResponseShape(valueToInspect, depth = 0) {
  if (valueToInspect === null) {
    return { type: 'null' };
  }

  if (Array.isArray(valueToInspect)) {
    return {
      type: 'array',
      length: valueToInspect.length,
      firstItem:
        valueToInspect.length > 0 && depth < 3
          ? getResponseShape(valueToInspect[0], depth + 1)
          : undefined,
    };
  }

  if (typeof valueToInspect === 'object') {
    const entries = Object.entries(valueToInspect).slice(0, 30);
    const fields = {};

    if (depth < 3) {
      for (const [key, child] of entries) {
        const safeKey = key
          .replace(/[^a-zA-Z0-9_.-]/g, '')
          .slice(0, 80);

        if (safeKey) {
          fields[safeKey] = getResponseShape(child, depth + 1);
        }
      }
    }

    return {
      type: 'object',
      keys: entries
        .map(([key]) =>
          key.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 80)
        )
        .filter(Boolean),
      fields,
    };
  }

  if (typeof valueToInspect === 'string') {
    return {
      type: 'string',
      length: valueToInspect.length,
    };
  }

  return { type: typeof valueToInspect };
}

function getEndpointDescription(endpoint) {
  try {
    const parsed = new URL(endpoint);

    return {
      host: parsed.host,
      path: parsed.pathname,
      protocol: parsed.protocol,
      hasQueryString: Boolean(parsed.search),
    };
  } catch {
    return {
      host: 'invalid_endpoint',
      path: 'unavailable',
      protocol: 'unavailable',
      hasQueryString: false,
    };
  }
}

function getSafeResponseDiagnostics(response, responseText) {
  const contentType =
    response.headers.get('content-type') || '';

  const trimmedBody = responseText.trim();

  let parsedJson = null;
  let isValidJson = false;

  if (trimmedBody) {
    try {
      parsedJson = JSON.parse(trimmedBody);
      isValidJson = true;
    } catch {
      // The response is not valid JSON.
    }
  }

  return {
    httpStatus: response.status,
    httpOk: response.ok,
    contentType,
    bodyLength: Buffer.byteLength(responseText, 'utf8'),
    bodyEmpty: trimmedBody.length === 0,
    isValidJson,
    responseFormat: !trimmedBody
      ? 'empty'
      : isValidJson
        ? 'json'
        : 'non_json_text',
    responseShape: isValidJson
      ? getResponseShape(parsedJson)
      : {
          type: trimmedBody.length
            ? 'non_json_text'
            : 'empty',
        },
  };
}

function classifyNetworkError(error) {
  const code =
    error && typeof error.code === 'string'
      ? error.code
      : '';

  const name =
    error && typeof error.name === 'string'
      ? error.name
      : '';

  if (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    code === 'ETIMEDOUT'
  ) {
    return 'DEALER_CENTER_TIMEOUT';
  }

  if (
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN'
  ) {
    return 'DEALER_CENTER_DNS_ERROR';
  }

  if (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH'
  ) {
    return 'DEALER_CENTER_CONNECTION_ERROR';
  }

  return 'DEALER_CENTER_NETWORK_ERROR';
}

async function submitToDealerCenter(xml) {
  const diagnosticId = createDiagnosticId();
  const startedAt = Date.now();

  const endpoint =
    process.env.DEALER_CENTER_API_URL ||
    DEFAULT_ENDPOINT;

  const token =
    process.env.DEALER_CENTER_ACCESS_TOKEN;

  const timeoutMs = Number(
    process.env.DEALER_CENTER_TIMEOUT_MS || 30000
  );

  logDiagnostic('submission_started', {
    diagnosticId,
    endpoint: getEndpointDescription(endpoint),
    tokenConfigured: Boolean(token),
    timeoutMs:
      Number.isFinite(timeoutMs) && timeoutMs > 0
        ? timeoutMs
        : 30000,
    xmlProvided: typeof xml === 'string' && xml.length > 0,
    xmlByteLength:
      typeof xml === 'string'
        ? Buffer.byteLength(xml, 'utf8')
        : 0,
  });

  if (!token) {
    logDiagnostic('submission_configuration_failed', {
      diagnosticId,
      reason: 'access_token_missing',
    });

    const error = new Error(
      'Dealer Center access token is not configured.'
    );

    error.code = 'CONFIGURATION_ERROR';
    throw error;
  }

  if (typeof xml !== 'string' || !xml.trim()) {
    logDiagnostic('submission_validation_failed', {
      diagnosticId,
      reason: 'xml_missing_or_empty',
    });

    const error = new Error(
      'Dealer Center application XML is missing.'
    );

    error.code = 'XML_GENERATION_ERROR';
    throw error;
  }

  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs <= 0
  ) {
    logDiagnostic('submission_configuration_failed', {
      diagnosticId,
      reason: 'invalid_timeout_configuration',
    });

    const error = new Error(
      'Dealer Center timeout configuration is invalid.'
    );

    error.code = 'CONFIGURATION_ERROR';
    throw error;
  }

  logDiagnostic('dealer_center_request_sending', {
    diagnosticId,
    method: 'POST',
    contentType: 'application/xml',
    accept: 'text/plain, application/json, */*',
  });

  let response;
  let responseText = '';

  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/xml',
        Accept: 'text/plain, application/json, */*',
        access_token: token,
      },
      body: xml,
      signal: AbortSignal.timeout(timeoutMs),
    });

    logDiagnostic('dealer_center_http_response_received', {
      diagnosticId,
      httpStatus: response.status,
      httpOk: response.ok,
      headersReceived: true,
      timeToHeadersMs: Date.now() - startedAt,
    });

    responseText = await response.text();

    logDiagnostic('dealer_center_response_body_read', {
      diagnosticId,
      bodyReadSuccessfully: true,
      bodyLength: Buffer.byteLength(responseText, 'utf8'),
    });
  } catch (cause) {
    const errorCode = classifyNetworkError(cause);

    logDiagnostic('dealer_center_network_failure', {
      diagnosticId,
      errorCode,
      errorType:
        cause && cause.name
          ? cause.name
          : 'UnknownError',
      networkErrorCode:
        cause && typeof cause.code === 'string'
          ? cause.code
          : undefined,
      durationMs: Date.now() - startedAt,
      outcome: 'unknown_do_not_resubmit_until_checked',
    });

    const error = new Error(
      'Dealer Center response could not be confirmed. Do not submit the same application again until Dealer Center is checked.'
    );

    error.code = 'SUBMISSION_UNKNOWN';
    error.diagnosticId = diagnosticId;
    error.cause = cause;

    throw error;
  }

  const responseDiagnostics =
    getSafeResponseDiagnostics(response, responseText);

  logDiagnostic('dealer_center_response_diagnostics', {
    diagnosticId,
    ...responseDiagnostics,
  });

  if (!response.ok) {
    logDiagnostic('submission_rejected', {
      diagnosticId,
      httpStatus: response.status,
      durationMs: Date.now() - startedAt,
      outcome: 'http_rejected',
    });

    const error = new Error(
      `Dealer Center rejected the application (HTTP ${response.status}).`
    );

    error.code = 'DEALER_CENTER_REJECTED';
    error.status = response.status;
    error.diagnosticId = diagnosticId;

    throw error;
  }

  const extraction = extractGuid(responseText);

  if (!extraction.prospectId) {
    logDiagnostic('prospect_id_extraction_failed', {
      diagnosticId,
      responseFormat: extraction.responseFormat,
      responseBodyLength: responseDiagnostics.bodyLength,
      responseWasEmpty: responseDiagnostics.bodyEmpty,
      httpStatus: response.status,
      durationMs: Date.now() - startedAt,
      outcome: 'unknown_do_not_resubmit_until_checked',
    });

    const error = new Error(
      'Dealer Center responded, but its prospect ID could not be verified. Check Dealer Center before trying again.'
    );

    error.code = 'SUBMISSION_UNKNOWN';
    error.status = response.status;
    error.diagnosticId = diagnosticId;

    throw error;
  }

  logDiagnostic('submission_succeeded', {
    diagnosticId,
    httpStatus: response.status,
    prospectIdFound: true,
    prospectIdField: extraction.matchedField,
    durationMs: Date.now() - startedAt,
  });

  return {
    prospectId: extraction.prospectId,
    diagnosticId,
  };
}

module.exports = {
  buildApplicationXml,
  submitToDealerCenter,
};
