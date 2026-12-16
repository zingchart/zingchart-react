'use strict';

// Config for end-to-end tests (real zingchart in headless Chrome).
module.exports = {
  ...require('./.mocharc.js'),
  spec: ['test/e2e/*.spec.js'],
  timeout: 30000,
};
