/** The points product added for the customer when they went to checkout, so the cart can warn before it is taken out. */
let autoId: string | null = null;

export const rememberAutoAdded = (productId: string) => {
  autoId = productId;
};
export const autoAddedId = () => autoId;
export const forgetAutoAdded = () => {
  autoId = null;
};

/** What the customer is told when they try to take the added product out. */
export const AUTO_REMOVE_MESSAGE =
  'This product was added to complete your order. If you remove it, your order cannot be placed - when you press Proceed to checkout, it (or a similar product) will be added again automatically.';
