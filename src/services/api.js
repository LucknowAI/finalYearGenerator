// API Configuration
// Check for runtime config first (injected by Cloud Run), then build-time env, then fallback to localhost
const API_BASE_URL = window.RUNTIME_CONFIG?.BACKEND_URL || 
                     process.env.REACT_APP_BACKEND_URL || 
                     'http://localhost:5000';

// API Endpoints
export const API_ENDPOINTS = {
  PROCESS_FORM: `${API_BASE_URL}/process-form`,
  HEALTH: `${API_BASE_URL}/health`,
};

// Export base URL for any custom usage
export const BASE_URL = API_BASE_URL;
