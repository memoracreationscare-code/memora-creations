'use strict';

const { ok, asyncHandler } = require('../utils/http');
const { stats } = require('../middleware/requestLog');

const getPerformance = asyncHandler(async (_req, res) => {
  ok(res, stats());
});

module.exports = { getPerformance };
