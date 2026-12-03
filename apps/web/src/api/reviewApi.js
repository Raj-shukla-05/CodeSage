import api from './axios';

export const reviewApi = {
  submitReview: async (code, language) => (await api.post('/review', { code, language })).data,
  getHistory: async (page = 1, limit = 10) => (await api.get('/reviews', { params: { page, limit } })).data,
  getReviewById: async (id) => (await api.get(`/reviews/${id}`)).data,
  deleteReview: async (id) => (await api.delete(`/reviews/${id}`)).data,
};
