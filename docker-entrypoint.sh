#!/bin/sh
# Startup script for Cloud Run to inject runtime environment variables

# Replace placeholder in config.js with actual environment variable
sed -i "s|__BACKEND_URL__|${BACKEND_URL}|g" /app/build/config.js

# Start nginx or your web server
exec "$@"
