// const router = require('express').Router();
// const ctrl = require('../controllers/carController');

// router.get('/', ctrl.getCars);
// router.get('/:id', ctrl.getCarById);

// module.exports = router;
//-----

const router = require("express").Router();
const ctrl = require("../controllers/carController");

// Featured route must come before /:id.
router.get("/featured", ctrl.getFeaturedCars);

router.get("/", ctrl.getCars);
router.get("/:id", ctrl.getCarById);

module.exports = router;
