'use strict';

const nodemailer = require('nodemailer');
const { randomUUID } = require('node:crypto');

function getValue(object, path) {
  return path.split('.').reduce((value, key) => {
    return value && value[key] !== undefined && value[key] !== null
      ? value[key]
      : '';
  }, object);
}

function firstValue(object, paths) {
  for (const path of paths) {
    const value = getValue(object, path);
    if (value !== '') return value;
  }
  return '';
}

function csvCell(value) {
  const text = String(value ?? '').replace(/\r\n|\r|\n/g, ' ').trim();
  return `"${text.replace(/"/g, '""')}"`;
}

function buildCsv(payload) {
  const columns = [];

  function add(header, paths) {
    columns.push({
      header,
      value: (data) => firstValue(data, paths),
    });
  }

  function addFields(section, objectPath, fields) {
    for (const field of fields) {
      add(`${section}.${field.header || field.name}`, field.paths || [
        `${objectPath}.${field.name}`,
      ]);
    }
  }

  function addAddress(section, objectPath) {
    addFields(section, objectPath, [
      { name: 'street_no' },
      { name: 'street_name' },
      { name: 'apt_no' },
      { name: 'city' },
      { name: 'state' },
      { name: 'zip_code' },
    ]);
  }

  function addEmployment(section, objectPath, includeStatus = true) {
    if (includeStatus) {
      add(`${section}.employment_status`, [
        `${objectPath}.employment_status`,
      ]);
    }

    add(`${section}.employed_by`, [`${objectPath}.employed_by`]);
    add(`${section}.work_phone_no`, [
      `${objectPath}.work_phone`,
      `${objectPath}.work_phone_no`,
    ]);
    add(`${section}.years_employed`, [`${objectPath}.years_employed`]);
    add(`${section}.months_employed`, [`${objectPath}.months_employed`]);
    add(`${section}.job_title`, [`${objectPath}.job_title`]);
    add(`${section}.monthly_gross`, [`${objectPath}.monthly_gross`]);
    add(`${section}.supervisor_name`, [`${objectPath}.supervisor_name`]);
    add(`${section}.supervisor_phone`, [`${objectPath}.supervisor_phone`]);

    add(`${section}.emp_address.street_name`, [
      `${objectPath}.emp_address.street_name`,
    ]);
    add(`${section}.emp_address.suite_no`, [
      `${objectPath}.emp_address.suite_no`,
    ]);
    add(`${section}.emp_address.city`, [
      `${objectPath}.emp_address.city`,
    ]);
    add(`${section}.emp_address.state`, [
      `${objectPath}.emp_address.state`,
    ]);
    add(`${section}.emp_address.zip_code`, [
      `${objectPath}.emp_address.zip_code`,
    ]);
  }

  // Dealer and application information documented in the PDF.
  add('dealer.partner_dealer_id', ['_config.partner_dealer_id']);
  add('dealer.dealership_name', ['_config.dealership_name']);
  add('dealer.dealercenter_dealer_id', ['_config.dealercenter_dealer_id']);
  add('application_info.id', ['_meta.id']);
  add('application_info.submit_datetime', ['_meta.submit_datetime']);
  add('application_info.source', ['_meta.source']);
  add('application_info.linkID', ['_meta.linkID']);

  // Primary applicant.
  addFields('primary_applicant_data', 'primary', [
    { name: 'first_name' },
    { name: 'middle_name' },
    { name: 'last_name' },
    { name: 'ssn' },
    { name: 'dob' },
    { name: 'email_address' },
    { name: 'home_phone' },
    { name: 'mobile_phone' },
    { name: 'other_phone' },
    { name: 'drivers_license_id_number' },
    { name: 'drivers_license_state' },
    { name: 'drivers_license_exp_date' },
  ]);

  addAddress('primary_applicant_data.current_address', 'primary.current_address');

  addFields('primary_applicant_data', 'primary', [
    { name: 'years_at_address' },
    { name: 'months_at_address' },
    { name: 'residence_owned_by' },
    { name: 'landlord_mortgage_co_name' },
    { name: 'landlord_phone' },
    { name: 'current_residence_monthly_cost' },
  ]);

  addAddress('primary_applicant_data.previous_address', 'primary.previous_address');

  addFields('primary_applicant_data', 'primary', [
    { name: 'years_at_prev_address' },
    { name: 'months_at_prev_address' },
    { name: 'other_income_amount' },
    { name: 'other_income_source' },
    { name: 'other_income_phone' },
    { name: 'checking_bank_name' },
    { name: 'savings_bank_name' },
    { name: 'direct_deposit_bank_name' },
    { name: 'nearest_living_relative_name' },
    { name: 'nearest_living_relative_address' },
    { name: 'nearest_living_relative_city' },
    { name: 'nearest_living_relative_state' },
    { name: 'nearest_living_relative_zip' },
    { name: 'nearest_living_relative_phone' },
  ]);

  addEmployment(
    'primary_applicant_data.current_employment_data',
    'primary.current_employment_data',
    true,
  );

  addEmployment(
    'primary_applicant_data.previous_employment_data',
    'primary.previous_employment_data',
    false,
  );

  // The PDF defines first and second co-applicant sections.
  for (const [section, objectPath] of [
    ['first_coapplicant_data', 'first_coapplicant'],
    ['second_coapplicant_data', 'second_coapplicant'],
  ]) {
    addFields(section, objectPath, [
      { name: 'first_name' },
      { name: 'middle_name' },
      { name: 'last_name' },
      { name: 'ssn' },
      { name: 'dob' },
      { name: 'email_address' },
      { name: 'home_phone' },
      { name: 'mobile_phone' },
      { name: 'other_phone' },
      { name: 'drivers_license_id_number' },
      { name: 'drivers_license_state' },
      { name: 'drivers_license_exp_date' },
    ]);

    addAddress(`${section}.current_address`, `${objectPath}.current_address`);

    addFields(section, objectPath, [
      { name: 'years_at_address' },
      { name: 'months_at_address' },
      { name: 'residence_owned_by' },
      { name: 'current_residence_monthly_cost' },
    ]);

    addEmployment(
      `${section}.current_employment_data`,
      `${objectPath}.current_employment_data`,
      true,
    );
  }

  // Vehicle and trade-in information.
  add('vehicle.selected_from_inventory.ac_vehicle_id', [
    'vehicle.selected_from_inventory.ac_vehicle_id',
  ]);
  add('vehicle.selected_from_inventory.stock_number', [
    'vehicle.selected_from_inventory.stock_number',
  ]);
  add('vehicle.selected_from_inventory.model_year', [
    'vehicle.selected_from_inventory.model_year',
  ]);
  add('vehicle.selected_from_inventory.manufacturer', [
    'vehicle.selected_from_inventory.manufacturer',
  ]);
  add('vehicle.selected_from_inventory.model', [
    'vehicle.selected_from_inventory.model',
  ]);
  add('vehicle.selected_from_inventory.style', [
    'vehicle.selected_from_inventory.style',
  ]);
  add('vehicle.down_payment_amount', ['vehicle.down_payment_amount']);
  add('vehicle.vehicle_interested_in', ['vehicle.vehicle_interested_in']);
  add('vehicle.trade_in_description', ['vehicle.trade_in_description']);
  add('vehicle.trade_in_payoff', ['vehicle.trade_in_payoff']);
  add('application_data.comments', ['comments']);

  const config = {
    partner_dealer_id: process.env.DEALER_CENTER_PARTNER_DEALER_ID || '',
    dealership_name: process.env.DEALER_CENTER_DEALERSHIP_NAME || 'AutoEx',
    dealercenter_dealer_id: process.env.DEALER_CENTER_DEALER_ID || '',
  };

  const meta = {
    id: randomUUID(),
    submit_datetime: new Date().toISOString(),
    source: 'AutoEx Website',
    linkID: '',
  };

  const data = {
    ...payload,
    _config: config,
    _meta: meta,
  };

  const header = columns.map((column) => csvCell(column.header)).join(',');
  const row = columns
    .map((column) => csvCell(column.value(data)))
    .join(',');

  return `${header}\r\n${row}\r\n`;
}

async function sendLoanApplicationCsvEmail(payload) {
  // Keep this disabled until Dealer Center confirms the CSV mapping and
  // approves the email destination and transport for sensitive applications.
  if (
    process.env.DEALER_CENTER_EMAIL_ENABLED !== 'true' ||
    process.env.DEALER_CENTER_EMAIL_APPROVED !== 'true'
  ) {
    const error = new Error('Dealer Center email delivery is not approved or enabled.');
    error.code = 'CONFIGURATION_ERROR';
    throw error;
  }

  const required = [
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'SMTP_FROM',
  ];

  if (required.some((name) => !process.env[name])) {
    const error = new Error('SMTP configuration is incomplete.');
    error.code = 'CONFIGURATION_ERROR';
    throw error;
  }

  const port = Number(process.env.SMTP_PORT);
  const secure = process.env.SMTP_SECURE === 'true';

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    requireTLS: !secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });

  const csv = buildCsv(payload);
  const attachmentName = `AutoEx_Loan_Application_${randomUUID()}.csv`;

  try {
    const result = await transporter.sendMail({
      from: process.env.SMTP_FROM,
      to: process.env.DEALER_CENTER_LEAD_EMAIL || '27952391@leadsprod.dealercenter.net',
      subject: 'AutoEx Loan Application',
      text: 'A loan application CSV is attached.',
      attachments: [
        {
          filename: attachmentName,
          content: Buffer.from(`\uFEFF${csv}`, 'utf8'),
          contentType: 'text/csv; charset=utf-8',
        },
      ],
    });

    if (!result.accepted || result.accepted.length === 0) {
      const error = new Error('The email server did not accept the recipient.');
      error.code = 'EMAIL_NOT_ACCEPTED';
      throw error;
    }

    // Do not log applicant data, CSV contents, recipient details, or SMTP errors.
    return { emailAccepted: true };
  } catch (error) {
    if (error.code === 'CONFIGURATION_ERROR') throw error;

    const safeError = new Error('The loan application email could not be sent.');
    safeError.code = 'EMAIL_DELIVERY_FAILED';
    throw safeError;
  } finally {
    transporter.close();
  }
}

module.exports = {
  buildCsv,
  sendLoanApplicationCsvEmail,
};