async function sendDelayAlert(projectId, userId) {
  throw new Error('SMS service not configured. Integrate a provider and set credentials.');
}

module.exports = { sendDelayAlert };
