import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blendRating } from '../src/controllers/catalog.controller';

/* The shown rating is the admin's starting rating PLUS real reviews: both the average and the count move. */
test('no real review: the admin rating is shown untouched', () => {
  assert.deepEqual(blendRating({ rating: 4.5, ratingCount: 120 }), {});
  assert.deepEqual(blendRating({ rating: 4.5, ratingCount: 120, realRating: 0, realRatingCount: 0 }), {});
});

test('a real review is added on top of the admin rating and the count goes up', () => {
  // 120 admin ratings at 4.5 plus one real 1-star review: (4.5*120 + 1)/121 = 4.47 -> 4.5, count 121.
  assert.deepEqual(blendRating({ rating: 4.5, ratingCount: 120, realRating: 1, realRatingCount: 1 }), { rating: 4.5, ratingCount: 121 });
  // 5.0 with 1 admin rating plus one real 3-star: (5 + 3)/2 = 4, count 2.
  assert.deepEqual(blendRating({ rating: 5, ratingCount: 1, realRating: 3, realRatingCount: 1 }), { rating: 4, ratingCount: 2 });
});

test('a product with no admin rating shows the real one; a numeric label counts up, a text label stays', () => {
  assert.deepEqual(blendRating({ rating: 0, ratingCount: 0, realRating: 4, realRatingCount: 2 }), { rating: 4, ratingCount: 2 });
  assert.equal((blendRating({ rating: 5, ratingCount: 12, ratingLabel: '12', realRating: 5, realRatingCount: 3 }) as { ratingLabel?: string }).ratingLabel, '15');
  assert.equal((blendRating({ rating: 5, ratingCount: 20000, ratingLabel: '20K', realRating: 5, realRatingCount: 3 }) as { ratingLabel?: string }).ratingLabel, undefined);
});
