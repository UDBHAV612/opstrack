import mongoose from 'mongoose';

export const statuses = ['open', 'investigating', 'resolved'];
export const severities = ['low', 'medium', 'high', 'critical'];

const changeSchema = new mongoose.Schema({
  fromStatus: { type: String, enum: statuses, default: null },
  toStatus: { type: String, enum: statuses, required: true },
  changedAt: { type: Date, required: true },
}, { _id: false });

const incidentSchema = new mongoose.Schema({
  serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true, immutable: true },
  title: { type: String, required: true, trim: true },
  description: String,
  severity: { type: String, enum: severities, default: 'medium', required: true },
  assignee: { type: String, trim: true, default: null },
  status: { type: String, enum: statuses, default: 'open', required: true },
  statusHistory: {
    type: [changeSchema],
    default: () => [{ fromStatus: null, toStatus: 'open', changedAt: new Date() }],
  },
  resolvedAt: { type: Date, default: null },
  archivedAt: { type: Date, default: null },
}, { timestamps: true });

export default mongoose.model('Incident', incidentSchema);
