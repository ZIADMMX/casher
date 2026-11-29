// Facade: keeps the old import path. Real code lives in ./crm/*.
module.exports = {
  ...require('./crm/audit'),
  ...require('./crm/companies'),
  ...require('./crm/leads'),
  ...require('./crm/pipeline'),
  ...require('./crm/activities'),
  ...require('./crm/compliance'),
  ...require('./crm/customFields'),
};
