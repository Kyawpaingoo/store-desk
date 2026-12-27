const { FAKE_STORE_URL, SHOPIFY_STORE_DOMAIN } = process.env;
const realFetch = globalThis.fetch;

globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  return url.hostname === SHOPIFY_STORE_DOMAIN
    ? realFetch(new URL(url.pathname, FAKE_STORE_URL), init)
    : realFetch(input, init);
};
