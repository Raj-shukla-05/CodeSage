import express from 'express';
import { notes } from './routes/notes';
import { trash } from './routes/trash';

export const app = express();
app.use(express.json());
app.use('/notes', notes);
app.use('/trash', trash);
