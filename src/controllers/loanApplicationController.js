
"use strict";

const {
  submitLoanApplication: sendToDealerCenter,
} = require("../services/dealerCenterLoanApplicationService");

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function plainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

function sendError(res, status, code, message, extra = {}) {
  return res.status(status).json({
    success: false,
    code,
    message,
    ...extra,
  });
}

function validationError(message, field) {
  const error = new Error(message);
  error.code = "INVALID_REQUEST";
  error.field = field;
  return error;
}

function validatePrimaryApplicant(primary) {
  const firstName = String(primary.first_name || "").trim();
  const lastName = String(primary.last_name || "").trim();

  const hasContact = [
    primary.home_phone,
    primary.mobile_phone,
    primary.email_address,
  ].some((value) => String(value || "").trim());

  if (
    (!firstName && !lastName) ||
    (!firstName && !hasContact) ||
    (!lastName && !hasContact)
  ) {
    throw validationError(
      "Enter the applicant's first and last name, or one name plus a phone number or email address.",
      "primary.first_name"
    );
  }
}

async function submitLoanApplication(req, res) {
  try {
    const body = plainObject(req.body);

    const submissionId = String(body.submissionId || "").trim();

    if (!UUID_PATTERN.test(submissionId)) {
      return sendError(
        res,
        400,
        "INVALID_SUBMISSION_ID",
        "The submission ID is invalid. Refresh the form and try again."
      );
    }

    validatePrimaryApplicant(plainObject(body.primary));

    const consent = plainObject(body.consent);

    if (
      consent.agree_terms !== "true" &&
      consent.agree_terms !== true
    ) {
      return sendError(
        res,
        422,
        "CONSENT_REQUIRED",
        "You must accept the application authorization before submitting.",
        { field: "consent.agree_terms" }
      );
    }

    // Forward the application directly.
    // No Prisma, database lookup, or applicant-data persistence.
    const result = await sendToDealerCenter(body);

    return res.status(200).json({
      success: true,
      submissionId,
      prospectId: result.prospectId,
      message:
        "Your application was successfully submitted to DealerCenter.",
    });
  } catch (error) {
    if (error && error.field) {
      return sendError(
        res,
        422,
        "VALIDATION_ERROR",
        error.message,
        { field: error.field }
      );
    }

    const code = error && error.code ? error.code : "";

    if (code === "INVALID_REQUEST") {
      return sendError(
        res,
        422,
        "VALIDATION_ERROR",
        error.message
      );
    }

    if (code === "CONFIGURATION_ERROR") {
      return sendError(
        res,
        503,
        "DEALER_CENTER_NOT_CONFIGURED",
        "DealerCenter submission is not configured. Please contact AutoEx."
      );
    }

    if (code === "DEALER_CENTER_REJECTED") {
      return sendError(
        res,
        502,
        "DEALER_CENTER_REJECTED",
        "DealerCenter rejected the application."
      );
    }

    if (code === "SUBMISSION_UNKNOWN") {
      return sendError(
        res,
        504,
        "SUBMISSION_UNKNOWN",
        "DealerCenter's response could not be confirmed. Check DealerCenter before retrying."
      );
    }

    // Never log applicant information, XML, tokens, or request bodies.
    console.error(
      "Loan application submission failed:",
      code || "INTERNAL_ERROR"
    );

    return sendError(
      res,
      500,
      "INTERNAL_ERROR",
      "The application could not be submitted. Please contact AutoEx."
    );
  }
}

module.exports = { submitLoanApplication };
