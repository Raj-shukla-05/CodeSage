import express from 'express';
import { notes } from './routes/notes';
import { search } from './routes/search';

export const app = express();
app.use(express.json());
app.use('/notes', notes);
app.use('/search', search);
