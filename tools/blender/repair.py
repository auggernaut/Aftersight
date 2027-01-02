"""Community-owned variant of the service model."""
import service


def build():
    service.build(coop=True)
