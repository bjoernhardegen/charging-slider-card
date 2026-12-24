"""Update entity that composes its release notes with the code of the Marketplace."""

import json
from pathlib import Path
from types import SimpleNamespace

from homeassistant.components.marketplace.update import RepositoryUpdateEntity
from homeassistant.components.update import UpdateEntity, UpdateEntityFeature


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    """Set up the entity from the release written by container.ts."""
    path = Path(hass.config.path("www", "release.json"))
    release = json.loads(await hass.async_add_executor_job(path.read_text, "utf-8"))
    async_add_entities([ReleasePreview(release)])


class ReleasePreview(UpdateEntity):
    """The next release, as users see it before they update."""

    _attr_name = "Charging Slider Card"
    _attr_supported_features = UpdateEntityFeature.RELEASE_NOTES

    def __init__(self, release):
        """Initialize."""
        self._release = release
        self._attr_installed_version = release["previousTag"]
        self._attr_latest_version = release["tag"]

    async def async_release_notes(self):
        """Return the notes exactly as the Marketplace would."""
        tag, previous = self._release["tag"], self._release["previousTag"]
        # The release workflow uses the tag as the name of the release
        releases = [
            SimpleNamespace(tag_name=tag, name=tag, body=self._release["notes"]),
            SimpleNamespace(tag_name=previous, name=previous, body=""),
        ]
        marketplace_entity = SimpleNamespace(
            latest_version=tag,
            installed_version=previous,
            repository=SimpleNamespace(
                pending_restart=False,
                releases=SimpleNamespace(objects=releases),
                data=SimpleNamespace(published_tags=[tag, previous]),
            ),
        )
        return await RepositoryUpdateEntity.async_release_notes(marketplace_entity)
