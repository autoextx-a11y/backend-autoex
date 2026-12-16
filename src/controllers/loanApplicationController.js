'use strict';

const {
  sendLoanApplicationCsvEmail,
} = require('../services/dealerCenterCsvEmailService');

function hasObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

async function submitLoanApplication(req, res) {
  try {
    const payload = req.body;

    if (
      !hasObject(payload) ||
      !hasObject(payload.primary) ||
      !hasObject(payload.vehicle)
    ) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_REQUEST',
        message: 'Application information is incomplete.',
      });
    }

    const primary = payload.primary;
    const selected = payload.vehicle.selected_from_inventory;

    if (
      !String(primary.first_name || '').trim() ||
      !String(primary.last_name || '').trim() ||
      !String(primary.dob || '').trim() ||
      !String(primary.email_address || '').trim()
    ) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_REQUIRED_FIELDS',
        message: 'First name, last name, date of birth, and email are required.',
      });
    }

    if (
      !hasObject(selected) ||
      !String(selected.stock_number || '').trim() ||
      !String(selected.model_year || '').trim() ||
      !String(selected.manufacturer || '').trim() ||
      !String(selected.model || '').trim()
    ) {
      return res.status(400).json({
        success: false,
        code: 'VEHICLE_REQUIRED',
        message: 'Select a vehicle before submitting.',
      });
    }

    if (
      ![primary.home_phone, primary.mobile_phone, primary.other_phone]
        .some((value) => String(value || '').trim())
    ) {
      return res.status(400).json({
        success: false,
        code: 'PHONE_REQUIRED',
        message: 'At least one applicant phone number is required.',
      });
    }

    // Send one CSV email. Do not call the XML service or store the application.
    await sendLoanApplicationCsvEmail(payload);

    return res.status(200).json({
      success: true,
      delivery: 'EMAIL_ACCEPTED',
      message: 'Your application email was sent successfully.',
    });
  } catch (error) {
    if (error.code === 'CONFIGURATION_ERROR') {
      return res.status(503).json({
        success: false,
        code: 'CONFIGURATION_ERROR',
        message: 'Loan application email is not configured or approved yet.',
      });
    }

    if (error.code === 'EMAIL_NOT_ACCEPTED' ||
        error.code === 'EMAIL_DELIVERY_FAILED') {
      return res.status(502).json({
        success: false,
        code: error.code,
        message: 'The application email could not be delivered. Please contact AutoEx.',
      });
    }

    // Never log the request body, CSV, applicant details, or raw mail error.
    console.error(
      '[loan-application] Email submission failed:',
      error.code || 'UNEXPECTED_ERROR',
    );

    return res.status(500).json({
      success: false,
      code: 'INTERNAL_ERROR',
      message: 'The application could not be submitted. Please contact AutoEx.',
    });
  }
}

module.exports = { submitLoanApplication };