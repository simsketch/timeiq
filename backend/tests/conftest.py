import pytest
import stripe


class NoStripe(stripe.HTTPClient):
    """Any Stripe call a test didn't mock fails here instead of reaching api.stripe.com."""
    name = "no-network"

    def request_with_retries(self, method, url, headers, post_data=None, **kw):
        raise stripe.APIConnectionError(f"Stripe call not mocked: {method} {url}")


@pytest.fixture(autouse=True)
def no_stripe(monkeypatch):
    monkeypatch.setattr(stripe, "default_http_client", NoStripe())
