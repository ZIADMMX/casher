// Production info logging in one place. Silent under jest so test output stays readable.
function logInfo(...args) {
  if (process.env.NODE_ENV !== 'test') console.log(...args);
}

module.exports = { logInfo };
