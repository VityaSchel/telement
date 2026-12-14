/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type MouseEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import classNames from "classnames";
import { Virtuoso, type Components, type VirtuosoHandle } from "react-virtuoso";
import { Button, ContextMenu, Heading, MenuItem } from "@vector-im/compound-web";
import {
    CloseIcon,
    DeleteIcon,
    FavouriteIcon,
    LockOffIcon,
    PlusIcon,
    SearchIcon,
    StickerIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import { _t } from "../../../core/i18n/i18n";
import { AutoHideScrollbar } from "../../../core/utils/Scrollbar";
import { RovingGridIndexProvider } from "../../../core/roving";
import { RovingButton } from "../../../core/EmojiPicker/RovingButton";
import { PickerSearchField } from "../../core/PickerSearchField";
import { EmptyStateView } from "../../core/EmptyStateView";
import { useReleaseSearchFocus } from "../../core/pickerSearch";
import { usePickerGrid } from "../../core/usePickerGrid";
import { PickerNotice } from "../../core/PickerNotice";
import { StickerImage, type StickerItem } from "../StickerImage";
import type { MediaAnimation } from "../../core/MediaAnimation";
import { useHoverOrFocus } from "../../core/useHoverOrFocus";
import { StickerPackStrip, type StickerPickerTab } from "./StickerPackStrip";
import styles from "./StickerPickerView.module.css";

export type { StickerPickerTab } from "./StickerPackStrip";

/** Telegram's 5 columns of 60px stickers in the 340px panel. */
const STICKERS_PER_ROW = 5;
const ROW_HEIGHT = 64;

/**
 * A sticker in the picker.
 */
export interface StickerPickerSticker extends StickerItem {
    /** Whether it is among the user's favorites, which its menu offers to change. */
    favorite: boolean;
}

/**
 * A group of stickers in the grid: the favorites, the recent ones, a pack, or the stickers a search found.
 */
export interface StickerPickerSection {
    /** Unique among the sections; a pack strip tab with the same ID scrolls to it. */
    id: string;
    kind: "favorites" | "recent" | "pack" | "results";
    /** The header above the stickers; the stickers a search found have none. */
    title?: string;
    stickers: StickerPickerSticker[];
    /** A button at the end of the header, such as the legacy pack's "Move to Telement's packs". */
    action?: string;
}

export interface StickerPickerViewSnapshot {
    /** The pack strip's tabs, in order: favorites, recent, then each pack. */
    tabs: StickerPickerTab[];
    /** What the grid shows: every section, or what the search found (nothing when it found nothing). */
    sections: StickerPickerSection[];
    /** The search query, as typed. */
    query: string;
    /** Whether to say, once, that stickers aren't end-to-end encrypted, as in an encrypted room. */
    showEncryptionNotice: boolean;
    animation: MediaAnimation;
}

export interface StickerPickerViewActions {
    search: (query: string) => void;
    /** Sends a sticker to the room, which closes the picker. */
    send: (sectionId: string, stickerId: string) => void;
    /** Adds the sticker to the favorites, or removes it from them. */
    toggleFavorite: (sectionId: string, stickerId: string) => void;
    removeFromRecent: (stickerId: string) => void;
    /** Empties the recent stickers, from the × on their header. */
    clearRecent: () => void;
    /** Opens the preview of the sticker's pack, which closes the picker. */
    viewPack: (sectionId: string, stickerId: string) => void;
    dismissEncryptionNotice: () => void;
    createPack: () => void;
    /** Runs a section's {@link StickerPickerSection.action}. */
    runSectionAction: (sectionId: string) => void;
}

export type StickerPickerViewModel = ViewModel<StickerPickerViewSnapshot, StickerPickerViewActions>;

interface StickerPickerViewProps {
    vm: StickerPickerViewModel;
}

type ListItem =
    | { type: "header"; section: StickerPickerSection }
    | { type: "row"; section: StickerPickerSection; stickers: StickerPickerSticker[]; first: number };

// Stable component identities, so that Virtuoso keeps its rows on every render. The grid's rows are its direct
// children, the headers among them, as a grid may own only rows.
const GridList: Components<ListItem>["List"] = ({ ref, ...props }) => <div {...props} ref={ref} role="grid" />;

const GridItem: Components<ListItem>["Item"] = ({ item, ...props }) => (
    <div
        {...props}
        role="row"
        className={item.type === "row" ? styles.row : undefined}
        // Tells the picker which section is at the top, for the pack strip
        data-section={item.section.id}
    />
);

const gridComponents = { List: GridList, Item: GridItem };

interface StickerCellProps {
    section: StickerPickerSection;
    sticker: StickerPickerSticker;
    id: string;
    animation: MediaAnimation;
    onSend: (sectionId: string, stickerId: string) => void;
}

/** A sticker in the grid: sends on click, Enter or Space, and plays while hovered or focused when looping is off. */
const StickerCell = React.memo(function StickerCell({
    section,
    sticker,
    id,
    animation,
    onSend,
}: StickerCellProps): JSX.Element {
    const [active, hoverOrFocusHandlers] = useHoverOrFocus();
    return (
        <div role="gridcell" className={styles.cell} data-section-id={section.id} data-sticker-id={sticker.id}>
            <RovingButton
                id={id}
                className={styles.sticker}
                aria-label={sticker.label}
                onClick={() => onSend(section.id, sticker.id)}
                {...hoverOrFocusHandlers}
                focusOnMouseOver
            >
                <StickerImage sticker={sticker} animation={animation} active={active} className={styles.image} />
            </RovingButton>
        </div>
    );
});

interface MenuTarget {
    section: StickerPickerSection;
    sticker: StickerPickerSticker;
}

/**
 * The composer drawer's Stickers tab, as in Telegram for macOS: a strip of the user's packs at the top (favorites,
 * recent, then each pack), a search below it that scrolls away with the stickers, and the stickers in a grid of five
 * columns grouped by pack. Clicking a sticker sends it; right-clicking it opens its menu, from which its pack's preview
 * opens. An × on the Recent header empties the recent stickers. Arrow keys move through the grid and typing anywhere
 * searches.
 */
export function StickerPickerView({ vm }: Readonly<StickerPickerViewProps>): JSX.Element {
    const { tabs, sections, query, showEncryptionNotice, animation } = useViewModel(vm);
    const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
    const [selectedTab, setSelectedTab] = useState<string | undefined>(tabs[0]?.id);
    const [showHighlight, setShowHighlight] = useState(false);
    const [menuTarget, setMenuTarget] = useState<MenuTarget>();
    const pickerRef = useRef<HTMLElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const virtuosoRef = useRef<VirtuosoHandle>(null);
    const pendingScroll = useRef<string | undefined>(undefined);
    const gridId = useId();
    const stickerIdBase = useId();

    const items = useMemo<ListItem[]>(() => {
        const flat: ListItem[] = [];
        for (const section of sections) {
            if (section.title) flat.push({ type: "header", section });
            for (let first = 0; first < section.stickers.length; first += STICKERS_PER_ROW) {
                flat.push({
                    type: "row",
                    section,
                    stickers: section.stickers.slice(first, first + STICKERS_PER_ROW),
                    first,
                });
            }
        }
        return flat;
    }, [sections]);

    // A picked tab stays selected while the grid scrolls to its section, which may stop short of the top when the
    // sections after it are short, until the user scrolls themselves
    const pickedTab = useRef<string | undefined>(undefined);
    const updateSelectedTab = useCallback((): void => {
        if (!scrollElement) return;
        if (pickedTab.current !== undefined) {
            setSelectedTab(pickedTab.current);
            return;
        }
        const visibleTop = scrollElement.getBoundingClientRect().top;
        const firstVisible = Array.from(scrollElement.querySelectorAll<HTMLElement>("[data-section]")).find(
            (node) => node.getBoundingClientRect().bottom > visibleTop,
        );
        const section = firstVisible?.dataset.section;
        setSelectedTab(tabs.some((tab) => tab.id === section) ? section : undefined);
    }, [scrollElement, tabs]);

    // Virtuoso renders new rows after it reports a new range or gets new items, so look at them in the next frame
    const pendingTabUpdate = useRef(0);
    const scheduleTabUpdate = useCallback((): void => {
        cancelAnimationFrame(pendingTabUpdate.current);
        pendingTabUpdate.current = requestAnimationFrame(updateSelectedTab);
    }, [updateSelectedTab]);

    useEffect(() => {
        scheduleTabUpdate();
        return () => cancelAnimationFrame(pendingTabUpdate.current);
    }, [scheduleTabUpdate]);

    useEffect(() => {
        if (!scrollElement) return;
        const userScrolls = ["wheel", "touchstart", "pointerdown", "keydown"];
        const releasePickedTab = (): void => {
            pickedTab.current = undefined;
        };
        scrollElement.addEventListener("scroll", updateSelectedTab, { passive: true });
        for (const type of userScrolls) scrollElement.addEventListener(type, releasePickedTab, { passive: true });
        return () => {
            scrollElement.removeEventListener("scroll", updateSelectedTab);
            for (const type of userScrolls) scrollElement.removeEventListener(type, releasePickedTab);
        };
    }, [scrollElement, updateSelectedTab]);

    const scrollToSection = useCallback(
        (sectionId: string): void => {
            const index = items.findIndex((item) => item.section.id === sectionId);
            if (index >= 0) virtuosoRef.current?.scrollToIndex({ index, align: "start" });
            pickedTab.current = sectionId;
            setSelectedTab(sectionId);
        },
        [items],
    );

    // A tab picked during a search clears it first, and scrolls once the sections are back
    useEffect(() => {
        const sectionId = pendingScroll.current;
        if (sectionId === undefined || query !== "") return;
        pendingScroll.current = undefined;
        scrollToSection(sectionId);
    }, [query, scrollToSection]);

    const onTabSelected = useCallback(
        (sectionId: string): void => {
            if (query === "") {
                scrollToSection(sectionId);
                return;
            }
            pendingScroll.current = sectionId;
            vm.search("");
        },
        [query, scrollToSection, vm],
    );

    const onSearch = useCallback(
        (value: string): void => {
            vm.search(value);
            pickedTab.current = undefined;
            setShowHighlight(value.trim() !== "");
            // The search field scrolls with the stickers: bring it and the best matches back into view
            scrollElement?.scrollTo({ top: 0 });
        },
        [scrollElement, vm],
    );

    // Cleared with the pointer, the search hands the focus to the strip
    const focusStrip = useCallback((): void => {
        pickerRef.current?.querySelector<HTMLElement>("[role=tab][tabindex='0']")?.focus({ preventScroll: true });
    }, []);
    const releaseSearchFocus = useReleaseSearchFocus(query, focusStrip);

    const { gridProps, onSearchKeyDown } = usePickerGrid({
        searchRef,
        query,
        showHighlight,
        setShowHighlight,
        scrollElement,
    });

    // The menu is the grid's: right-clicking a sticker names it, and anywhere else opens nothing
    const onGridContextMenu = useCallback(
        (event: MouseEvent): void => {
            const cell =
                event.target instanceof Element ? event.target.closest<HTMLElement>("[data-sticker-id]") : null;
            const section = sections.find((candidate) => candidate.id === cell?.dataset.sectionId);
            const sticker = section?.stickers.find((candidate) => candidate.id === cell?.dataset.stickerId);
            if (!section || !sticker) {
                event.preventDefault();
                return;
            }
            setMenuTarget({ section, sticker });
        },
        [sections],
    );

    const renderItem = useCallback(
        (_index: number, item: ListItem): React.ReactNode => {
            if (item.type === "header") {
                const { section } = item;
                return (
                    <div role="gridcell" className={styles.header}>
                        <Heading as="h2" className={styles.title}>
                            {section.title}
                        </Heading>
                        {section.action && (
                            <button
                                type="button"
                                className={styles.headerAction}
                                onClick={() => vm.runSectionAction(section.id)}
                            >
                                {section.action}
                            </button>
                        )}
                        {section.kind === "recent" && (
                            <button
                                type="button"
                                className={styles.headerClear}
                                aria-label={_t("telement|stickers|clear_recent")}
                                title={_t("telement|stickers|clear_recent")}
                                onClick={vm.clearRecent}
                            >
                                <CloseIcon aria-hidden />
                            </button>
                        )}
                    </div>
                );
            }
            return item.stickers.map((sticker) => (
                <StickerCell
                    key={sticker.id}
                    // A sticker can be in Favorites, Recent and its pack, so the section is part of its ID
                    id={`${stickerIdBase}-${item.section.id}-${sticker.id}`}
                    section={item.section}
                    sticker={sticker}
                    animation={animation}
                    onSend={vm.send}
                />
            ));
        },
        [animation, stickerIdBase, vm],
    );

    if (tabs.length === 0) {
        return (
            <section ref={pickerRef} className={styles.picker} aria-label={_t("telement|stickers|title")}>
                <EmptyStateView
                    Icon={StickerIcon}
                    title={_t("telement|stickers|empty_title")}
                    description={_t("telement|stickers|empty_description")}
                >
                    <Button kind="primary" size="md" onClick={vm.createPack}>
                        {_t("telement|stickers|create_pack")}
                    </Button>
                </EmptyStateView>
            </section>
        );
    }

    let menu: React.ReactNode = null;
    if (menuTarget) {
        const { section, sticker } = menuTarget;
        menu = (
            <>
                <MenuItem
                    Icon={StickerIcon}
                    label={_t("telement|stickers|view_pack")}
                    onSelect={() => vm.viewPack(section.id, sticker.id)}
                />
                <MenuItem
                    Icon={FavouriteIcon}
                    label={
                        sticker.favorite
                            ? _t("telement|stickers|remove_from_favorites")
                            : _t("telement|stickers|add_to_favorites")
                    }
                    onSelect={() => vm.toggleFavorite(section.id, sticker.id)}
                />
                {section.kind === "recent" && (
                    <MenuItem
                        Icon={DeleteIcon}
                        label={_t("telement|stickers|remove_from_recent")}
                        onSelect={() => vm.removeFromRecent(sticker.id)}
                    />
                )}
            </>
        );
    }

    return (
        <RovingGridIndexProvider {...gridProps}>
            {({ onKeyDownHandler }) => (
                <section
                    ref={pickerRef}
                    className={styles.picker}
                    onKeyDown={onKeyDownHandler}
                    aria-label={_t("telement|stickers|title")}
                >
                    <StickerPackStrip
                        tabs={tabs}
                        selectedTab={selectedTab}
                        onTabSelected={onTabSelected}
                        controlsId={items.length > 0 ? gridId : undefined}
                        endButton={{
                            label: _t("telement|stickers|create_pack"),
                            icon: <PlusIcon aria-hidden />,
                            onClick: vm.createPack,
                        }}
                    />
                    {/* As in Telegram, the search below the strip scrolls away with the stickers */}
                    <AutoHideScrollbar
                        className={classNames(styles.body, { [styles.bodyShowHighlight]: showHighlight })}
                        wrappedRef={setScrollElement}
                    >
                        {showEncryptionNotice && (
                            <PickerNotice
                                Icon={LockOffIcon}
                                text={_t("telement|stickers|encryption_notice")}
                                onDismiss={vm.dismissEncryptionNotice}
                            />
                        )}
                        <PickerSearchField
                            className={styles.search}
                            value={query}
                            showHighlight={showHighlight}
                            onChange={onSearch}
                            releaseFocus={releaseSearchFocus}
                            onKeyDown={(event) => onSearchKeyDown(event, onKeyDownHandler)}
                            ref={searchRef}
                            aria-controls={items.length > 0 ? gridId : undefined}
                        />
                        {items.length === 0 ? (
                            <EmptyStateView
                                size="compact"
                                Icon={SearchIcon}
                                description={_t("telement|stickers|no_results")}
                                className={styles.noResults}
                            />
                        ) : (
                            <ContextMenu
                                title={_t("telement|stickers|sticker_options")}
                                showTitle={false}
                                hasAccessibleAlternative={true}
                                onOpenChange={(open) => {
                                    if (!open) setMenuTarget(undefined);
                                }}
                                trigger={
                                    <div
                                        id={gridId}
                                        className={classNames(styles.groups, {
                                            [styles.groupsWithoutHeader]: items[0]?.type === "row",
                                        })}
                                        onContextMenu={onGridContextMenu}
                                    >
                                        {scrollElement && (
                                            <Virtuoso
                                                ref={virtuosoRef}
                                                customScrollParent={scrollElement}
                                                data={items}
                                                defaultItemHeight={ROW_HEIGHT}
                                                components={gridComponents}
                                                itemContent={renderItem}
                                                rangeChanged={scheduleTabUpdate}
                                            />
                                        )}
                                    </div>
                                }
                            >
                                {menu}
                            </ContextMenu>
                        )}
                    </AutoHideScrollbar>
                </section>
            )}
        </RovingGridIndexProvider>
    );
}
