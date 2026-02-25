const cloudinary = require('cloudinary').v2;

function ensureConfigured() {
  if (!process.env.CLOUDINARY_URL) {
    throw new Error('Cloudinary is not configured. Set CLOUDINARY_URL in environment.');
  }
  cloudinary.config({ secure: true });
}

async function uploadPhoto(file, options = {}) {
  ensureConfigured();
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(options, (error, result) => {
        if (error) return reject(error);
        resolve(result.secure_url);
      })
      .end(file.buffer);
  });
}

module.exports = { uploadPhoto };
