/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, {
    type JSX,
    type KeyboardEvent,
    type RefObject,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import classNames from "classnames";
import { Menu } from "@vector-im/compound-web";
import ChevronDownIcon from "@vector-im/compound-design-tokens/assets/web/icons/chevron-down";

import { type ViewModel } from "../../../core/viewmodel/ViewModel";
import { useViewModel } from "../../../core/viewmodel/useViewModel";
import { Avatar } from "../../core/Avatar";
import rowStyles from "../SettingsRow.module.css";
import { FilterableChoices, type ValueRowChoice } from "./FilterableChoices";
import { ValueRowMenuItem } from "./ValueRowMenuItem";
import styles from "./ValueRowView.module.css";

/** A menu of more options than this starts with a search pill that filters them. */
const MAX_OPTIONS_WITHOUT_FILTER = 20;

/** One of the choices a {@link ValueRowView} offers in its menu. */
export interface ValueRowOption {
    /** Identifies the choice to the view model. */
    key: string;
    /** The choice as the menu, and the row once it is chosen, show it. */
    label: string;
    /**
     * What else a long menu's filter finds the choice by, such as a language's name in the user's own language where
     * the label is its own name.
     */
    searchTerms?: string[];
}

/** The person or room a {@link ValueRowView} is about, drawn as a 36px avatar before its label. */
export interface ValueRowAvatar {
    /** The Matrix ID, which picks the letter avatar's color. */
    id: string;
    /** The name, whose first letter the letter avatar shows. */
    name: string;
    /** The photo's URL, if there is one. */
    src?: string;
}

/** What {@link ValueRowView} shows. */
export interface ValueRowViewSnapshot {
    /** What the setting is, at the row's start. */
    label: string;
    /** A second line under the label in 13px secondary text, such as a person's Matrix ID. */
    description?: string;
    /** Makes the row a 52px two-line row with this avatar before the label. */
    avatar?: ValueRowAvatar;
    /** The current value at the row's end, in secondary text. */
    value: string;
    /** The choices the row's menu offers. */
    options: ValueRowOption[];
    /** The key of the chosen option, checked in the menu. */
    selectedKey?: string;
    /** Whether the value can't be changed: the row then shows it without a chevron or a menu. */
    disabled: boolean;
    /**
     * The label of a last menu item, such as "Custom…", that lets the user type a value of their own. It is checked
     * while no option is chosen.
     */
    customLabel?: string;
    /** While the user types their own value: what the field at the row's end holds. */
    customValue?: string;
}

/** What {@link ValueRowView} can do. */
export interface ValueRowViewActions {
    /** Chooses one of the options. */
    select: (key: string) => void;
    /** Replaces the value with a field to type one in, after the custom item was chosen. */
    startCustom: () => void;
    /** Updates what the field holds as the user types. */
    setCustomValue: (value: string) => void;
    /** Applies the typed value, when the field loses focus or the user presses Enter. */
    commitCustom: () => void;
    /** Leaves the field without applying it, when the user presses Escape. */
    cancelCustom: () => void;
}

/** The view model of {@link ValueRowView}. */
export type ValueRowViewModel = ViewModel<ValueRowViewSnapshot, ValueRowViewActions>;

/** Props for {@link ValueRowView}. */
export interface ValueRowViewProps {
    /** The view model of the row. */
    vm: ValueRowViewModel;
    /** Extra class name for the row. */
    className?: string;
}

/**
 * A setting with a value, as Telegram for macOS draws one: the label at the start, the value and a chevron at the end.
 * The row opens a menu of the choices with the chosen one checked; a long menu starts with a search pill. Stack rows in
 * a {@link SettingsRowList}.
 *
 * @example
 * ```tsx
 * <ValueRowView vm={cameraRowViewModel} />
 * ```
 */
export function ValueRowView({ vm, className }: Readonly<ValueRowViewProps>): JSX.Element {
    const { label, description, avatar, value, options, selectedKey, disabled, customLabel, customValue } =
        useViewModel(vm);
    const [open, setOpen] = useState(false);
    const editing = customValue !== undefined;
    const triggerRef = useRef<HTMLButtonElement>(null);
    const returnFocusRef = useRef(false);

    // The row replaces the field, so it takes the focus back after Enter or Escape, but not after a click away
    useLayoutEffect(() => {
        if (editing || !returnFocusRef.current) return;
        returnFocusRef.current = false;
        triggerRef.current?.focus();
    }, [editing]);

    const start = (
        <>
            {avatar && (
                // The label names the row, so the avatar is only decoration
                <Avatar
                    className={rowStyles.avatar}
                    id={avatar.id}
                    name={avatar.name}
                    src={avatar.src}
                    size="36px"
                    aria-hidden
                />
            )}
            <span className={rowStyles.text}>
                <span className={rowStyles.label}>{label}</span>
                {description && <span className={rowStyles.description}>{description}</span>}
            </span>
        </>
    );
    const rowClassName = classNames(rowStyles.row, { [rowStyles.twoLine]: !!avatar }, className);

    if (editing) {
        return (
            <div className={rowClassName} data-settings-row="">
                {start}
                <CustomValueField vm={vm} label={label} value={customValue} returnFocusRef={returnFocusRef} />
            </div>
        );
    }

    if (disabled) {
        return (
            <div className={rowClassName} data-settings-row="" aria-disabled="true">
                {start}
                <span className={rowStyles.end}>
                    <span className={rowStyles.value}>{value}</span>
                </span>
            </div>
        );
    }

    const choices: ValueRowChoice[] = options.map(({ key, label: optionLabel, searchTerms }) => ({
        key: `option-${key}`,
        label: optionLabel,
        searchTerms,
        checked: key === selectedKey,
        onSelect: () => vm.select(key),
    }));
    if (customLabel !== undefined) {
        const checked = choices.every((choice) => !choice.checked);
        choices.push({ key: "custom", label: customLabel, checked, onSelect: vm.startCustom });
    }
    const filterable = options.length > MAX_OPTIONS_WITHOUT_FILTER;

    return (
        <Menu
            className={filterable ? styles.filterable : undefined}
            open={open}
            onOpenChange={setOpen}
            title={label}
            showTitle={false}
            // Aligned with the value at the row's end
            align="end"
            trigger={
                <button
                    ref={triggerRef}
                    type="button"
                    className={classNames(rowClassName, rowStyles.interactive)}
                    data-settings-row=""
                >
                    {start}
                    <span className={rowStyles.end}>
                        <span className={rowStyles.value}>{value}</span>
                        <ChevronDownIcon className={rowStyles.chevron} aria-hidden />
                    </span>
                </button>
            }
        >
            {filterable ? (
                <FilterableChoices choices={choices} onClose={() => setOpen(false)} />
            ) : (
                choices.map(({ key, label: choiceLabel, checked, onSelect }) => (
                    <ValueRowMenuItem key={key} label={choiceLabel} checked={checked} onSelect={onSelect} />
                ))
            )}
        </Menu>
    );
}

/** Props for {@link CustomValueField}. */
interface CustomValueFieldProps {
    vm: ValueRowViewModel;
    label: string;
    value: string;
    /** Set when Enter or Escape leaves the field, for the row to take the focus back. */
    returnFocusRef: RefObject<boolean>;
}

/** The field that takes the row's value's place while the user types one of their own. */
function CustomValueField({ vm, label, value, returnFocusRef }: Readonly<CustomValueFieldProps>): JSX.Element {
    const inputRef = useRef<HTMLInputElement>(null);
    // Set when Escape left the field, so that losing focus then doesn't apply what it held
    const cancelled = useRef(false);

    // Radix returns focus to the replaced trigger as the menu closes, so focus the field after it
    useEffect(() => {
        const timer = setTimeout(() => inputRef.current?.focus());
        return () => clearTimeout(timer);
    }, []);

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
        if (event.key === "Enter") {
            event.preventDefault();
            returnFocusRef.current = true;
            // Applied on blur, so that a dialog the change opens can't blur the field into applying it twice
            inputRef.current?.blur();
        } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            returnFocusRef.current = true;
            cancelled.current = true;
            vm.cancelCustom();
        }
    };

    return (
        <input
            ref={inputRef}
            className={styles.field}
            type="number"
            aria-label={label}
            value={value}
            onChange={(event) => vm.setCustomValue(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => {
                if (!cancelled.current) vm.commitCustom();
            }}
        />
    );
}
