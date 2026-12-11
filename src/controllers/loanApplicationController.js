'use strict';

const { buildApplicationXml, submitToDealerCenter } = require('../services/dealerCenterLoanApplicationService');

function hasObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

async function submitLoanApplication(req, res) {
  try {
    const payload = req.body;
    if (!hasObject(payload) || !hasObject(payload.primary) || !hasObject(payload.vehicle)) {
      return res.status(400).json({ success: false, code: 'INVALID_REQUEST', message: 'Application information is incomplete.' });
    }
    const primary = payload.primary;
    const selected = payload.vehicle.selected_from_inventory;
    if (!String(primary.first_name || '').trim() || !String(primary.last_name || '').trim() || !String(primary.dob || '').trim() || !String(primary.email_address || '').trim()) {
      return res.status(400).json({ success: false, code: 'MISSING_REQUIRED_FIELDS', message: 'First name, last name, date of birth, and email are required.' });
    }
    if (!hasObject(selected) || !String(selected.stock_number || '').trim() || !String(selected.model_year || '').trim() || !String(selected.manufacturer || '').trim() || !String(selected.model || '').trim()) {
      return res.status(400).json({ success: false, code: 'VEHICLE_REQUIRED', message: 'Select a vehicle before submitting.' });
    }
    if (![primary.home_phone, primary.mobile_phone, primary.other_phone].some((v) => String(v || '').trim())) {
      return res.status(400).json({ success: false, code: 'PHONE_REQUIRED', message: 'At least one applicant phone number is required.' });
    }

    const xml = buildApplicationXml(payload);
    const result = await submitToDealerCenter(xml);
    // Intentionally do not persist payload, XML, SSN, or any application field.
    return res.status(200).json({ success: true, prospectId: result.prospectId, message: 'Application submitted to Dealer Center.' });
  } catch (error) {
    if (error.code === 'CONFIGURATION_ERROR') {
      return res.status(500).json({ success: false, code: error.code, message: 'Loan application service is not configured. Please contact AutoEx.' });
    }
    if (error.code === 'SUBMISSION_UNKNOWN') {
      return res.status(502).json({ success: false, code: error.code, message: error.message });
    }
    if (error.code === 'DEALER_CENTER_REJECTED') {
      return res.status(502).json({ success: false, code: error.code, message: error.message });
    }
    // Do not log request bodies, XML, error causes, or any applicant data.
    console.error('[loan-application] Request failed:', error.code || 'UNEXPECTED_ERROR');
    return res.status(500).json({ success: false, code: 'INTERNAL_ERROR', message: 'The application could not be submitted. Please contact AutoEx.' });
  }
}

module.exports = { submitLoanApplication };
