/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type FocusEvent, type JSX, type KeyboardEvent, type ReactNode, useLayoutEffect, useRef } from "react";
import classNames from "classnames";
import { EditInPlace, ErrorMessage, Heading, IconButton } from "@vector-im/compound-web";
import EditIcon from "@vector-im/compound-design-tokens/assets/web/icons/edit";

import { _t } from "../../../core/i18n/i18n";
import { type ViewModel } from "../../../core/viewmodel/ViewModel";
import { useViewModel } from "../../../core/viewmodel/useViewModel";
import styles from "./ProfileHeaderView.module.css";

/** What {@link ProfileHeaderView} shows. */
export interface ProfileHeaderViewSnapshot {
    /** The name others see, the header's title: the user's display name, or their Matrix ID without one. */
    displayName: string;
    /** The user's Matrix ID, their username, under the name. */
    userId: string;
    /** What the username's line, with its button, is named for assistive technologies. */
    userIdLabel: string;
    /** Whether the user may change their name. Without it, the header has no pencil. */
    canEditName: boolean;
    /** Whether the name is being edited, in a field in the title's place. */
    editingName: boolean;
    /** What the field holds while the name is being edited. */
    draftName: string;
    /** Whether the name is being saved. */
    savingName: boolean;
    /** The field's label. */
    nameLabel: string;
    /** What is said under the field while the name is being saved. */
    savingLabel: string;
    /** Why the name couldn't be saved, under the field, until it is edited or saved again. */
    nameError?: string;
}

/** What {@link ProfileHeaderView} can do. */
export interface ProfileHeaderViewActions {
    /** Turns the name into a field holding it. */
    editName: () => void;
    /** Follows what is typed in the field. */
    setDraftName: (name: string) => void;
    /** Turns the field back into the name, which keeps its saved value. */
    cancelNameEdit: () => void;
    /** Saves what the field holds and turns it back into the name. Rejects, leaving the field, when it can't be saved. */
    saveName: () => Promise<void>;
}

/** The view model of {@link ProfileHeaderView}. */
export type ProfileHeaderViewModel = ViewModel<ProfileHeaderViewSnapshot, ProfileHeaderViewActions>;

/** Props for {@link ProfileHeaderView}. */
export interface ProfileHeaderViewProps {
    /** The view model of the header. */
    vm: ProfileHeaderViewModel;
    /** The 64px photo at the header's start, with what changes it, such as a camera badge that opens a menu. */
    avatar: ReactNode;
    /** What follows the username on its line, such as a 28px button that copies it. */
    userIdButton?: ReactNode;
    /** What goes under the username, such as the user's status. */
    children?: ReactNode;
    /** Extra class name for the header. */
    className?: string;
}

/**
 * The top of the account's settings, as Telegram's settings start: the photo, the name as a 20px semibold title with the
 * username under it in 13px secondary text, and a pencil at the end that turns the name into a field. The field saves
 * with its Save button or Enter and turns back into the name with its Cancel button or Escape, or when the focus leaves
 * it unchanged; the focus goes into it as it opens and back to the pencil as it closes.
 *
 * @example
 * ```tsx
 * <ProfileHeaderView vm={profileHeaderViewModel} avatar={<AvatarSetting … />} userIdButton={<CopyButton … />} />
 * ```
 */
export function ProfileHeaderView({
    vm,
    avatar,
    userIdButton,
    children,
    className,
}: Readonly<ProfileHeaderViewProps>): JSX.Element {
    const {
        displayName,
        userId,
        userIdLabel,
        canEditName,
        editingName,
        draftName,
        savingName,
        nameLabel,
        savingLabel,
        nameError,
    } = useViewModel(vm);
    const fieldRef = useRef<HTMLInputElement>(null);
    const editButtonRef = useRef<HTMLButtonElement>(null);
    const wasEditing = useRef(editingName);
    // Whether the pencil takes the focus back as the field closes: not when the focus left the field to close it
    const focusEditButton = useRef(false);

    useLayoutEffect(() => {
        if (editingName === wasEditing.current) return;
        wasEditing.current = editingName;
        if (editingName) {
            const field = fieldRef.current;
            field?.focus();
            field?.setSelectionRange(field.value.length, field.value.length);
        } else if (focusEditButton.current) {
            focusEditButton.current = false;
            editButtonRef.current?.focus();
        }
    }, [editingName]);

    const close = (): void => {
        focusEditButton.current = true;
        vm.cancelNameEdit();
    };

    const onSave = async (): Promise<void> => {
        focusEditButton.current = true;
        try {
            await vm.saveName();
        } catch (e) {
            focusEditButton.current = false;
            // The field stays and takes the focus back once the saving is over and it is enabled again
            setTimeout(() => fieldRef.current?.focus());
            throw e;
        }
    };

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
        if (savingName) return;
        // Escape closes the field rather than the dialog around it, and Enter closes it when there's nothing to save
        if (event.key === "Escape" || (event.key === "Enter" && draftName === displayName)) {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    };

    const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (!savingName && draftName === displayName) vm.cancelNameEdit();
    };

    return (
        <div className={classNames(styles.header, { [styles.editing]: editingName }, className)}>
            <div className={styles.photo}>{avatar}</div>
            <div className={styles.details}>
                {editingName ? (
                    <div onBlur={onBlur}>
                        <EditInPlace
                            ref={fieldRef}
                            label={nameLabel}
                            value={draftName}
                            saveButtonLabel={_t("action|save")}
                            cancelButtonLabel={_t("action|cancel")}
                            savingLabel={savingLabel}
                            onChange={(event) => vm.setDraftName(event.target.value)}
                            onKeyDown={onKeyDown}
                            onSave={onSave}
                            onCancel={close}
                            autoComplete="off"
                        >
                            {nameError && <ErrorMessage>{nameError}</ErrorMessage>}
                        </EditInPlace>
                    </div>
                ) : (
                    <Heading as="p" size="sm" weight="semibold" className={styles.name}>
                        {displayName}
                    </Heading>
                )}
                <div className={styles.userId} role="group" aria-label={userIdLabel}>
                    <span className={styles.userIdText}>{userId}</span>
                    {userIdButton && <span className={styles.userIdButton}>{userIdButton}</span>}
                </div>
                {children}
            </div>
            {canEditName && !editingName && (
                <>
                    {/* The field's label, hidden, just before the pencil that opens the field, so that what finds a
                        setting by its label, such as the app's settings search, finds the pencil */}
                    <span className={styles.visuallyHidden}>{nameLabel}</span>
                    <IconButton
                        ref={editButtonRef}
                        className={styles.editButton}
                        size="36px"
                        tooltip={_t("telement|profile_header|edit_name")}
                        onClick={vm.editName}
                    >
                        <EditIcon />
                    </IconButton>
                </>
            )}
        </div>
    );
}
