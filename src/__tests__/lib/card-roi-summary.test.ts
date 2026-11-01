import { describe, expect, it } from 'vitest';
import { calculateCardROI, formatROIMessage } from '@/lib/card-roi';

describe('card ROI summary copy', () => {
  it('describes potential value even when no benefits have been used', () => {
    const roi = calculateCardROI([{ stickerValue: 20000, type: 'StatementCredit', isUsed: false }], 10000);
    expect(roi.usedBenefitValue).toBe(0);
    expect(formatROIMessage(roi)).toBe('Potential benefit value is 2× your annual fee');
  });
  it('names potential value at the fee threshold and below it', () => {
    expect(formatROIMessage(calculateCardROI([{ stickerValue: 10000, type: 'StatementCredit' }], 10000))).toBe('Potential benefit value covers your $100 annual fee');
    expect(formatROIMessage(calculateCardROI([{ stickerValue: 5000, type: 'StatementCredit' }], 10000))).toBe('Potential benefit value is $50 below your $100 annual fee');
  });
  it('keeps zero-fee and lounge exclusion behavior', () => {
    const roi = calculateCardROI([{ stickerValue: 10000, type: 'lounge' }], 0);
    expect(roi.totalBenefitValue).toBe(0);
    expect(formatROIMessage(roi)).toBe('No annual fee');
  });
});
