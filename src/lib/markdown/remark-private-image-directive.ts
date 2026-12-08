/**
 * Turn a `:::private-image` container directive into a locked figure.
 *
 * Authoring, in Markdown:
 *
 *     :::private-image{src="/img/private/photo.imgc.webp" alt="海边" caption="2026 夏"}
 *     :::
 *
 * The output is a bare `<figure>` carrying the attributes. The cover `<img>` and the password prompt
 * are assembled in the browser (`src/scripts/private-image.ts`), because the ciphertext must never be
 * turned into markup at build time — and because a figure with no visible content in the HTML is the
 * whole point: nothing in the page source says an image is hidden here.
 *
 * Runs in **remark**, not rehype: by the time rehype sees the tree the directive is already an element
 * and its attributes are gone. This mirrors `remark-encrypted-directive.ts`.
 */
import type { Root } from 'mdast';
import type { Node } from 'unist';
import { visit } from 'unist-util-visit';

interface ContainerDirective extends Node {
  name: string;
  attributes?: Record<string, string | null | undefined>;
  data?: Record<string, unknown>;
}

const str = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);

export function remarkPrivateImageDirective() {
  return (tree: Root) => {
    visit(tree, (node: Node) => {
      if (node.type !== 'containerDirective') return;
      const directive = node as ContainerDirective;
      if (directive.name !== 'private-image') return;

      const src = str(directive.attributes?.src);
      // Without a source there is nothing to show or unlock. Leaving it as a directive makes the
      // mistake visible in the output rather than silently dropping the block.
      if (!src) return;

      directive.data ??= {};
      directive.data.hName = 'figure';
      directive.data.hProperties = {
        className: ['private-image'],
        'data-private-image': '',
        'data-src': src,
        'data-alt': str(directive.attributes?.alt, '加密图片'),
        'data-caption': str(directive.attributes?.caption),
      };
    });
  };
}
