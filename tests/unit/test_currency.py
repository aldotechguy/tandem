import pytest

from tandem.domain.currency import (
    SUPPORTED_CURRENCIES,
    convert_to_base_cents,
    format_currency,
    validate_currency,
)


@pytest.mark.unit
@pytest.mark.regression
class TestCurrencyFormatting:
    def test_formats_ngn_default_tabular(self):
        assert format_currency(125_000_000, "NGN") == "₦1,250,000.00"
        assert format_currency(0, "NGN") == "₦0.00"
        assert format_currency(5050, "NGN") == "₦50.50"

    def test_formats_negative_ngn_with_leading_minus(self):
        assert format_currency(-5_000_000, "NGN") == "-₦50,000.00"

    def test_formats_secondary_currencies(self):
        assert format_currency(120_050, "USD") == "$1,200.50"
        assert format_currency(50_000, "GBP") == "£500.00"
        assert format_currency(25_000, "EUR") == "€250.00"

    def test_rejects_unsupported_currency(self):
        with pytest.raises(ValueError, match="Unsupported currency"):
            validate_currency("JPY")

    def test_supported_currencies_include_ngn_usd_gbp_eur(self):
        assert {"NGN", "USD", "GBP", "EUR"}.issubset(SUPPORTED_CURRENCIES)


@pytest.mark.unit
@pytest.mark.regression
class TestCurrencyConversion:
    def test_same_currency_returns_exact_cents(self):
        assert convert_to_base_cents(100_00, "NGN", "NGN", {}) == 100_00

    def test_converts_usd_to_ngn_using_fx_rate(self):
        # 1 USD = 1600 NGN -> $10.00 (1000 cents) = ₦16,000.00 (1_600_000 kobo)
        fx = {"USD": 1600.0}
        assert convert_to_base_cents(1000, "USD", "NGN", fx) == 1_600_000

    def test_missing_fx_rate_raises_value_error(self):
        with pytest.raises(ValueError, match="Missing FX rate"):
            convert_to_base_cents(1000, "GBP", "NGN", {"USD": 1600.0})
