'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import Button from '../common/Button';

export const ReviewButton = ({ onClick, loading, disabled }: { onClick?: () => void; loading?: boolean; disabled?: boolean }) => (
  <Button
    onClick={onClick}
    loading={loading}
    disabled={disabled}
    icon={Sparkles}
    variant="primary"
    className="review-submit"
  >
    Submit for AI Review
  </Button>
);

export default ReviewButton;
