from __future__ import annotations

CURRENCY_SYMBOLS: dict[str, str] = {
    "NGN": "₦",
    "USD": "$",
    "GBP": "£",
    "EUR": "€",
}

SUPPORTED_CURRENCIES: frozenset[str] = frozenset(CURRENCY_SYMBOLS.keys())


def validate_currency(currency: str) -> str:
    """Validate and normalize a supported ISO currency code."""
    code = currency.strip().upper()
    if code not in SUPPORTED_CURRENCIES:
        raise ValueError(f"Unsupported currency: {currency}")
    return code


def format_currency(amount_cents: int, currency: str = "NGN") -> str:
    """Format integer minor units (kobo/cents) with currency symbol and grouping."""
    code = validate_currency(currency)
    symbol = CURRENCY_SYMBOLS[code]
    sign = "-" if amount_cents < 0 else ""
    abs_cents = abs(amount_cents)
    major = abs_cents // 100
    minor = abs_cents % 100
    return f"{sign}{symbol}{major:,}.{minor:02d}"


def convert_to_base_cents(
    amount_cents: int,
    from_currency: str,
    base_currency: str,
    fx_rates_to_base: dict[str, float],
) -> int:
    """Convert integer minor units from a source currency into the space base currency."""
    src = validate_currency(from_currency)
    dst = validate_currency(base_currency)
    if src == dst:
        return amount_cents
    rate = fx_rates_to_base.get(src)
    if rate is None or rate <= 0:
        raise ValueError(f"Missing FX rate for {src} -> {dst}")
    return round(amount_cents * rate)
