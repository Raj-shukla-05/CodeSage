import express from 'express';
import { notes } from './routes/notes';

export const app = express();
app.use(express.json());
app.use('/notes', notes);
