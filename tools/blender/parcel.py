"""Community-owned variant of the courier model."""
import courier


def build():
    courier.build(coop=True)
