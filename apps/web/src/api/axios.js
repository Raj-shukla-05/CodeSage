import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 120000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

export default api;
