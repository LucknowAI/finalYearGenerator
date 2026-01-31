// API Configuration
// Use runtime config for Cloud Run compatibility
const API_BASE_URL = window.RUNTIME_CONFIG?.BACKEND_URL || 'http://localhost:5000';

// Log backend URL for debugging
console.log('🔗 Backend URL:', API_BASE_URL);

// API Endpoints
export const API_ENDPOINTS = {
  PROCESS_FORM: `${API_BASE_URL}/process-form`,
  HEALTH: `${API_BASE_URL}/health`,
};

// Export base URL for any custom usage
export const BASE_URL = API_BASE_URL;
