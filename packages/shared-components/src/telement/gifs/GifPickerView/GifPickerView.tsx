/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, {
    type ComponentType,
    type Dispatch,
    type JSX,
    type KeyboardEvent,
    type MouseEvent,
    type SVGAttributes,
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
} from "react";
import classNames from "classnames";
import { Virtuoso, type Components } from "react-virtuoso";
import { ContextMenu, MenuItem } from "@vector-im/compound-web";
import {
    BlockIcon,
    CloseIcon,
    ErrorIcon,
    HourglassIcon,
    OfflineIcon,
    SearchIcon,
    UnsaveIcon,
    VisibilityOnIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import { _t } from "../../../core/i18n/i18n";
import { AutoHideScrollbar } from "../../../core/utils/Scrollbar";
import {
    type IAction as RovingAction,
    type IState as RovingState,
    RovingGridIndexProvider,
    RovingStateActionType,
} from "../../../core/roving";
import { RovingButton } from "../../../core/EmojiPicker/RovingButton";
import { SearchFieldView } from "../../core/SearchFieldView";
import { EmptyStateView } from "../../core/EmptyStateView";
import { GifStrip, type GifPickerTab } from "./GifStrip";
import styles from "./GifPickerView.module.css";

export type { GifPickerTab } from "./GifStrip";

/** Telegram's three columns of GIFs, each cropped to fill its cell. */
export const GIFS_PER_ROW = 3;

/** A row's cells, 100px tall, and the 2px under them. */
const ROW_HEIGHT = 102;

/** Gray cells while a list loads: enough to fill the tab. */
const LOADING_CELLS = 4 * GIFS_PER_ROW;

/** GIPHY takes queries of up to 50 characters. */
const MAX_QUERY_LENGTH = 50;

/**
 * How GIFs move, as in chats: they loop, they show their first frame and play while hovered (GIFs don't play by
 * themselves), or they stay on their first frame (the system asks for reduced motion).
 */
export type GifAnimation = "loop" | "hover" | "still";

/**
 * A GIF in the grid.
 */
export interface GifPickerGif {
    /** Unique in its list. */
    id: string;
    /** The GIF, moving. */
    src: string;
    /** Its first frame, shown while it doesn't play. */
    stillSrc?: string;
    /** What it shows, for assistive technologies. */
    label: string;
}

/**
 * What the grid shows: GIFs, gray cells while they load, or why there are none: nothing found, too many searches for
 * now, no connection, GIPHY not answering, or GIF search turned off by GIPHY.
 */
export type GifPickerStatus = "loading" | "ready" | "noResults" | "rateLimited" | "offline" | "unavailable" | "badKey";

export interface GifPickerViewSnapshot {
    /** The strip's lists, in order: the user's GIFs (only when they have some), Trending, then the emoji. */
    tabs: GifPickerTab[];
    /** The list shown while there is no search. */
    selectedTab: string;
    /** The search query, as typed. A search replaces the selected list. */
    query: string;
    /** The GIFs of the list shown. */
    gifs: GifPickerGif[];
    status: GifPickerStatus;
    /** What follows the GIFs: nothing more, more to load at the end, more loading, or a page that failed. */
    more: "none" | "available" | "loading" | "failed";
    /** Whether the GIFs shown are the user's, which a right-click offers to remove; GIPHY's lists have no menu. */
    showsSavedGifs: boolean;
    /** Whether to say, once, that GIFs come from GIPHY, which sees the searches. */
    showPrivacyNotice: boolean;
    animation: GifAnimation;
}

export interface GifPickerViewActions {
    /** Shows a list of the strip, ending any search. */
    selectTab: (id: string) => void;
    /** Takes what the search field holds, which is searched after a pause in typing. */
    search: (query: string) => void;
    /** Searches what the field holds at once, as Enter asks. */
    submitSearch: () => void;
    /** Sends a GIF to the room, which closes the drawer. */
    send: (gifId: string) => void;
    /** Removes one of the user's GIFs from them, from its menu. */
    removeSavedGif: (gifId: string) => void;
    /** Loads the list's next page, once the grid's end is in view. */
    loadMore: () => void;
    /** Tries the list, or its next page, again after it failed. */
    retry: () => void;
    dismissPrivacyNotice: () => void;
}

export type GifPickerViewModel = ViewModel<GifPickerViewSnapshot, GifPickerViewActions>;

interface GifPickerViewProps {
    vm: GifPickerViewModel;
}

interface GifRow {
    first: number;
    gifs: GifPickerGif[];
}

interface GridContext {
    more: GifPickerViewSnapshot["more"];
    retry: () => void;
}

/** Gray cells standing in for GIFs that load. */
function Placeholders({ count }: Readonly<{ count: number }>): JSX.Element {
    return (
        <>
            {Array.from({ length: count }, (_, index) => (
                <div key={index} className={styles.placeholder} />
            ))}
        </>
    );
}

// Stable component identities, so that Virtuoso keeps its rows on every render. The grid's rows are its direct
// children, as a grid may own only rows.
const GridList: Components<GifRow, GridContext>["List"] = ({ ref, context: _context, ...props }) => (
    <div {...props} ref={ref} className={styles.list} role="grid" />
);

const GridItem: Components<GifRow, GridContext>["Item"] = ({ item: _item, context: _context, ...props }) => (
    <div {...props} role="row" className={styles.row} />
);

/** After the last row: gray cells while the next page loads, or Retry when it failed. */
const GridFooter: Components<GifRow, GridContext>["Footer"] = ({ context }) => {
    if (context?.more === "loading") {
        return (
            <div className={styles.row} aria-hidden>
                <Placeholders count={GIFS_PER_ROW} />
            </div>
        );
    }
    if (context?.more === "failed") {
        return (
            <div className={styles.moreFailed}>
                <button type="button" className={styles.textButton} onClick={context.retry}>
                    {_t("action|retry")}
                </button>
            </div>
        );
    }
    return null;
};

const gridComponents = { List: GridList, Item: GridItem, Footer: GridFooter };

/**
 * Whether a key pressed outside the search field belongs in it: a character typed without Ctrl, Alt or Meta, or
 * Backspace while there is a query to shorten. Space is left to the focused GIF, which it sends.
 */
function isSearchKey(event: KeyboardEvent, query: string): boolean {
    if (event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return false;
    if (event.key === "Backspace") return query !== "";
    return [...event.key].length === 1 && event.key.trim() !== "";
}

interface GifCellProps {
    gif: GifPickerGif;
    id: string;
    animation: GifAnimation;
    onSend: (gifId: string) => void;
}

/** A GIF in the grid, cropped to fill its cell: sends on click, Enter or Space, and plays while hovered or focused. */
const GifCell = React.memo(function GifCell({ gif, id, animation, onSend }: GifCellProps): JSX.Element {
    const [active, setActive] = useState(false);
    const moving = animation === "loop" || (animation === "hover" && active);
    return (
        <div role="gridcell" className={styles.cell} data-gif-id={gif.id}>
            <RovingButton
                id={id}
                className={styles.gif}
                aria-label={gif.label}
                onClick={() => onSend(gif.id)}
                onMouseEnter={() => setActive(true)}
                onMouseLeave={() => setActive(false)}
                onFocus={() => setActive(true)}
                onBlur={() => setActive(false)}
                focusOnMouseOver
            >
                <img
                    className={styles.image}
                    src={moving || !gif.stillSrc ? gif.src : gif.stillSrc}
                    alt=""
                    draggable={false}
                    loading="lazy"
                    decoding="async"
                />
            </RovingButton>
        </div>
    );
});

/** The GIF whose menu is open, and the GIFs the grid showed then, which it keeps until the menu closes. */
interface MenuTarget {
    gif: GifPickerGif;
    gifs: GifPickerGif[];
}

interface EmptyState {
    Icon: ComponentType<SVGAttributes<SVGElement>>;
    text: string;
    /** Whether trying again may help. */
    retry: boolean;
}

/** Why a list shows no GIFs, as one line, naming GIPHY where it is GIPHY's doing. */
function emptyState(status: GifPickerStatus): EmptyState | undefined {
    switch (status) {
        case "noResults":
            return { Icon: SearchIcon, text: _t("telement|gifs|no_results"), retry: false };
        case "rateLimited":
            return { Icon: HourglassIcon, text: _t("telement|gifs|rate_limited"), retry: false };
        case "offline":
            return { Icon: OfflineIcon, text: _t("telement|gifs|offline"), retry: true };
        case "unavailable":
            return { Icon: ErrorIcon, text: _t("telement|gifs|unavailable"), retry: true };
        case "badKey":
            return { Icon: BlockIcon, text: _t("telement|gifs|bad_key"), retry: false };
        default:
            return undefined;
    }
}

/**
 * The composer drawer's GIFs tab, as in Telegram for macOS: a strip of lists at the top (the user's GIFs, Trending,
 * then emoji, each searching GIPHY for its word), a search below it that scrolls away with the GIFs, and the list's GIFs
 * in a grid of three columns, each cropped to fill its cell, loading more at the end. Clicking a GIF sends it.
 * Right-clicking one of the user's GIFs, or Shift+F10 or the context menu key on it, opens its menu, which removes it;
 * GIPHY's GIFs have no menu, nor the browser's. Arrow keys move through the grid and typing anywhere searches. Gray
 * cells stand for GIFs that load, and one line says why there are none.
 */
export function GifPickerView({ vm }: Readonly<GifPickerViewProps>): JSX.Element {
    const { tabs, selectedTab, query, gifs, status, more, showsSavedGifs, showPrivacyNotice, animation } =
        useViewModel(vm);
    const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
    const [showHighlight, setShowHighlight] = useState(false);
    const [menuTarget, setMenuTarget] = useState<MenuTarget>();
    const searchRef = useRef<HTMLInputElement>(null);
    const gridId = useId();
    const gifIdBase = useId();

    // Leaving the user's GIFs unmounts their menu without closing it
    useEffect(() => {
        if (!showsSavedGifs) setMenuTarget(undefined);
    }, [showsSavedGifs]);

    // While a GIF's menu is open the grid doesn't change under it, even when the user's GIFs change on another device
    const shownGifs = menuTarget && showsSavedGifs ? menuTarget.gifs : gifs;
    const rows = useMemo<GifRow[]>(() => {
        const result: GifRow[] = [];
        for (let first = 0; first < shownGifs.length; first += GIFS_PER_ROW) {
            result.push({ first, gifs: shownGifs.slice(first, first + GIFS_PER_ROW) });
        }
        return result;
    }, [shownGifs]);
    const context = useMemo<GridContext>(() => ({ more, retry: vm.retry }), [more, vm]);

    const collectScrollElement = useCallback((element: HTMLDivElement | null): void => setScrollElement(element), []);

    const onTabSelected = useCallback(
        (id: string): void => {
            vm.selectTab(id);
            setShowHighlight(false);
            scrollElement?.scrollTo({ top: 0 });
        },
        [scrollElement, vm],
    );

    const onSearch = useCallback(
        (value: string): void => {
            vm.search(value);
            setShowHighlight(false);
            // The search field scrolls with the GIFs: bring it and the first results back into view
            scrollElement?.scrollTo({ top: 0 });
        },
        [scrollElement, vm],
    );

    const getGridCell = useCallback((node?: Element): Element | undefined => node?.parentElement ?? undefined, []);
    const getRow = useCallback(
        (node?: Element): Element | undefined => getGridCell(node)?.parentElement ?? undefined,
        [getGridCell],
    );
    const getRovingNode = useCallback((cell: Element): HTMLElement | undefined => {
        const node = cell.children[0];
        return node instanceof HTMLElement ? node : undefined;
    }, []);

    const onKeyDown = useCallback(
        (event: KeyboardEvent, state: RovingState, dispatch: Dispatch<RovingAction>): void => {
            const search = searchRef.current;
            if (search && event.target !== search && isSearchKey(event, query)) {
                search.focus();
                search.setSelectionRange(search.value.length, search.value.length);
                return;
            }

            // Down from the strip goes to the GIFs, up to the search field below it, as Tab can't reach it in a menu
            const tab = event.target instanceof HTMLElement ? event.target.closest("[role=tab]") : null;
            if (tab && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                if (event.key === "ArrowUp") search?.focus();
                else if (state.nodes.length > 0) {
                    setShowHighlight(true);
                    (state.activeNode ?? state.nodes[0]).focus();
                }
                event.preventDefault();
                event.stopPropagation();
                return;
            }

            // The first arrow from the search field marks the first GIF rather than moving past it
            if (state.activeNode && ["ArrowDown", "ArrowRight", "ArrowLeft", "ArrowUp"].includes(event.key)) {
                if (!showHighlight) {
                    setShowHighlight(true);
                    if (state.nodes.length > 0) {
                        dispatch({ type: RovingStateActionType.SetFocus, payload: { node: state.nodes[0] } });
                    }
                    event.preventDefault();
                    event.stopPropagation();
                }
            }
        },
        [query, showHighlight],
    );

    // While typing in the search, the arrows move the marked GIF without taking the focus from the field
    const shouldMoveFocus = useCallback((): boolean => document.activeElement !== searchRef.current, []);

    const onGridNavigation = useCallback(
        (_event: KeyboardEvent, focusNode: HTMLElement, state: RovingState): void => {
            if (getRow(state.activeNode) !== getRow(focusNode)) {
                focusNode.scrollIntoView({ behavior: "auto", block: "center", inline: "center" });
            }
        },
        [getRow],
    );

    const onSearchKeyDown = useCallback(
        (event: KeyboardEvent, onKeyDownHandler: (event: KeyboardEvent) => void): void => {
            if (event.key !== "Enter") {
                onKeyDownHandler(event);
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const marked = showHighlight
                ? scrollElement?.querySelector<HTMLElement>('[role="gridcell"] [tabindex="0"]')
                : null;
            if (marked) marked.click();
            else vm.submitSearch();
        },
        [scrollElement, showHighlight, vm],
    );

    // GIPHY's GIFs have no menu, here or the browser's
    const preventContextMenu = useCallback((event: MouseEvent): void => event.preventDefault(), []);

    // The menu is the grid's: right-clicking one of the user's GIFs names it, and anywhere else opens nothing
    const onSavedGridContextMenu = useCallback(
        (event: MouseEvent): void => {
            const cell = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-gif-id]") : null;
            const gif = shownGifs.find((candidate) => candidate.id === cell?.dataset.gifId);
            if (!gif) {
                event.preventDefault();
                return;
            }
            setMenuTarget({ gif, gifs: shownGifs });
        },
        [shownGifs],
    );

    // The context menu key opens the menu of the focused GIF by itself, but Shift+F10 doesn't on macOS: open it here,
    // where the browser would, from the GIF's middle
    const onSavedGridKeyDown = useCallback((event: KeyboardEvent): void => {
        if (event.key !== "F10" || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
        if (!(event.target instanceof HTMLElement)) return;
        event.preventDefault();
        const { left, top, width, height } = event.target.getBoundingClientRect();
        event.target.dispatchEvent(
            new globalThis.MouseEvent("contextmenu", {
                bubbles: true,
                cancelable: true,
                clientX: left + width / 2,
                clientY: top + height / 2,
            }),
        );
    }, []);

    const renderRow = useCallback(
        (_index: number, row: GifRow): React.ReactNode =>
            row.gifs.map((gif) => (
                <GifCell key={gif.id} id={`${gifIdBase}-${gif.id}`} gif={gif} animation={animation} onSend={vm.send} />
            )),
        [animation, gifIdBase, vm],
    );

    const empty = emptyState(status);
    let content: React.ReactNode;
    if (status === "loading") {
        content = (
            <div className={styles.loading} role="status" aria-label={_t("common|loading")}>
                <Placeholders count={LOADING_CELLS} />
            </div>
        );
    } else if (empty) {
        content = (
            <EmptyStateView size="compact" Icon={empty.Icon} description={empty.text} className={styles.state}>
                {empty.retry && (
                    <button type="button" className={styles.textButton} onClick={vm.retry}>
                        {_t("action|retry")}
                    </button>
                )}
            </EmptyStateView>
        );
    } else {
        const grid = (
            <div
                id={gridId}
                className={styles.grid}
                onContextMenu={showsSavedGifs ? onSavedGridContextMenu : preventContextMenu}
                onKeyDown={showsSavedGifs ? onSavedGridKeyDown : undefined}
            >
                {scrollElement && (
                    <Virtuoso
                        customScrollParent={scrollElement}
                        data={rows}
                        context={context}
                        computeItemKey={(_index, row) => row.first}
                        defaultItemHeight={ROW_HEIGHT}
                        components={gridComponents}
                        itemContent={renderRow}
                        endReached={more === "available" ? vm.loadMore : undefined}
                        increaseViewportBy={ROW_HEIGHT * 2}
                    />
                )}
            </div>
        );
        content = showsSavedGifs ? (
            <ContextMenu
                title={_t("telement|gifs|gif_options")}
                showTitle={false}
                hasAccessibleAlternative={true}
                onOpenChange={(open) => {
                    if (!open) setMenuTarget(undefined);
                }}
                trigger={grid}
            >
                {menuTarget && (
                    <MenuItem
                        Icon={UnsaveIcon}
                        label={_t("telement|gifs|remove_from_gifs")}
                        onSelect={() => vm.removeSavedGif(menuTarget.gif.id)}
                    />
                )}
            </ContextMenu>
        ) : (
            grid
        );
    }

    return (
        <RovingGridIndexProvider
            getGridCell={getGridCell}
            getRow={getRow}
            getRovingNode={getRovingNode}
            handleInputFields
            moveFocus={shouldMoveFocus}
            onGridNavigation={onGridNavigation}
            onKeyDown={onKeyDown}
        >
            {({ onKeyDownHandler }) => (
                <section className={styles.picker} onKeyDown={onKeyDownHandler} aria-label={_t("telement|gifs|title")}>
                    <GifStrip
                        tabs={tabs}
                        selectedTab={selectedTab}
                        onTabSelected={onTabSelected}
                        controlsId={status === "ready" ? gridId : undefined}
                    />
                    {/* As in Telegram, the search below the strip scrolls away with the GIFs */}
                    <AutoHideScrollbar
                        className={classNames(styles.body, { [styles.bodyShowHighlight]: showHighlight })}
                        wrappedRef={collectScrollElement}
                    >
                        {showPrivacyNotice && (
                            <div className={styles.notice} role="note">
                                <VisibilityOnIcon aria-hidden className={styles.noticeIcon} />
                                <span className={styles.noticeText}>{_t("telement|gifs|privacy_notice")}</span>
                                <button
                                    type="button"
                                    className={styles.noticeDismiss}
                                    aria-label={_t("action|dismiss")}
                                    onClick={vm.dismissPrivacyNotice}
                                >
                                    <CloseIcon aria-hidden />
                                </button>
                            </div>
                        )}
                        <SearchFieldView
                            className={styles.search}
                            value={query}
                            placeholder={_t("telement|gifs|search_placeholder")}
                            maxLength={MAX_QUERY_LENGTH}
                            onChange={onSearch}
                            onKeyDown={(event) => onSearchKeyDown(event, onKeyDownHandler)}
                            ref={searchRef}
                            aria-controls={status === "ready" ? gridId : undefined}
                        />
                        {content}
                    </AutoHideScrollbar>
                </section>
            )}
        </RovingGridIndexProvider>
    );
}
