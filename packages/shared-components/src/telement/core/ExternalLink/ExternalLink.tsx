/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ComponentProps, type JSX } from "react";
import classNames from "classnames";
import { Link } from "@vector-im/compound-web";
import { PopOutIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import styles from "./ExternalLink.module.css";

/**
 * Compound's `Link` props without `kind` and `size`, which come from the sentence, and `target`, which is always a
 * new tab.
 */
export type ExternalLinkProps = Omit<ComponentProps<typeof Link>, "kind" | "size" | "target"> & {
    href: string;
};

/**
 * A link in a sentence that leaves the app, as the app's own `ExternalLink` draws one: it opens in a new tab,
 * underlined in the accent and in the weight and size of the sentence around it, with the external icon after its
 * last word. It is Compound's `Link`, which the app's styles for plain links leave alone.
 */
export function ExternalLink({ children, className, ...props }: Readonly<ExternalLinkProps>): JSX.Element {
    return (
        <Link {...props} className={classNames(styles.link, className)} target="_blank">
            {children}
            {/* A word joiner, in a span that doesn't wrap, keeps the icon on the line of the link's last word rather
                than alone on the next */}
            <span className={styles.iconWrapper} aria-hidden>
                {"\u2060"}
                <PopOutIcon className={styles.icon} />
            </span>
        </Link>
    );
}
