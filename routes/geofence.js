const express = require('express');
const router = express.Router();
const verifyGeofence = require('../middleware/geofence');

router.post('/check', verifyGeofence, (req, res) => {
  res.json({
    success: true,
    data: {
      projectId: req.geofence.projectId,
      distanceMeters: Math.round(req.geofence.distanceMeters),
      radius: req.geofence.radius,
      isWithinGeofence: req.geofence.isWithinGeofence,
    },
  });
});

module.exports = router;
