import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: String,
  deletedAt: { type: Date, default: null },
  pendingIncident: { type: mongoose.Schema.Types.Mixed, select: false },
}, { timestamps: true });

export default mongoose.model('Service', serviceSchema);
