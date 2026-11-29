/** Someone tagged in a gig photo, as the viewer and grid show them. */
export type TaggedPerson = {
  /** Unique within one photo. */
  id: string;
  name: string;
  /** Their artist page. Null for an unpublished profile or a name-only tag. */
  href: string | null;
  /** An artist's handle, published or not. Null for a name-only tag. */
  handle: string | null;
  /** An artist's face. Null shows their first letter. */
  avatarFileId: string | null;
};

/**
 * Everyone tagged in a gig media row: artist profiles first, then people
 * tagged by name only, each in the order they were tagged.
 */
export function taggedPeople(media: {
  artists: {
    artistProfile: {
      id: string;
      handle: string;
      displayName: string;
      isPublished: boolean;
      avatarFileId: string | null;
    };
  }[];
  people: { name: string }[];
}): TaggedPerson[] {
  return [
    ...media.artists.map(({ artistProfile: a }) => ({
      id: `artist:${a.id}`,
      name: a.displayName,
      href: a.isPublished ? `/@${a.handle}` : null,
      handle: a.handle,
      avatarFileId: a.avatarFileId,
    })),
    ...media.people.map(({ name }) => ({
      id: `person:${name}`,
      name,
      href: null,
      handle: null,
      avatarFileId: null,
    })),
  ];
}
