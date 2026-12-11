'use strict';

const express = require('express');
const { submitLoanApplication } = require('../controllers/loanApplicationController');
const router = express.Router();

router.post('/', submitLoanApplication);

module.exports = router;
