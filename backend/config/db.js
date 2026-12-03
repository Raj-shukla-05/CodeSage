const dns = require('dns');
const mongoose = require('mongoose');

// Node on Windows can fail SRV lookups (querySrv ECONNREFUSED) with the system resolver; use public DNS.
dns.setServers(['8.8.8.8', '1.1.1.1']);
const logger = require('../utils/logger');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI);
    logger.info(`MongoDB Connected`);
  } catch (error) {
    logger.error(`Error connecting to MongoDB: ${error.message}`);
    // Do not crash the app immediately, but log it clearly
    process.exit(1);
  }
};

module.exports = connectDB;
