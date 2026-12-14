/*
Copyright 2024 New Vector Ltd.
Copyright 2020 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import classNames from "classnames";
import { CheckboxInput } from "@vector-im/compound-web";

import ContextMenu, {
    ChevronFace,
    type IProps as IContextMenuProps,
    MenuItem,
    MenuItemCheckbox,
    MenuItemRadio,
} from "../../structures/ContextMenu";
import { MenuRadioMark } from "../../../telement/menus/MenuRadioMark";

const noop = (): void => {};

interface IProps extends IContextMenuProps {
    className?: string;
    /** Telement: shown above the menu's list, such as the message menu's quick reactions. */
    header?: ReactNode;
}

interface IOptionListProps {
    first?: boolean;
    red?: boolean;
    label?: string;
    className?: string;
    children: ReactNode;
}

interface IOptionProps extends React.ComponentProps<typeof MenuItem> {
    icon?: ReactNode;
    isDestructive?: boolean;
}

interface ICheckboxProps extends React.ComponentProps<typeof MenuItemCheckbox> {
    icon?: ReactNode;
}

interface IRadioProps extends React.ComponentProps<typeof MenuItemRadio> {
    icon?: ReactNode;
}

export const IconizedContextMenuRadio: React.FC<IRadioProps> = ({ label, icon, active, className, ...props }) => {
    return (
        <MenuItemRadio
            {...props}
            className={classNames(className, "mx_IconizedContextMenu_item")}
            active={active}
            label={label}
        >
            <MenuRadioMark className="mx_IconizedContextMenu_selection" checked={active} />
            {icon}
            <span className="mx_IconizedContextMenu_label">{label}</span>
        </MenuItemRadio>
    );
};

export const IconizedContextMenuCheckbox: React.FC<ICheckboxProps> = ({ label, icon, active, className, ...props }) => {
    return (
        <MenuItemCheckbox
            {...props}
            className={classNames(className, "mx_IconizedContextMenu_item")}
            active={active}
            label={label}
        >
            {/* Telement: marks the option as Compound's menus do */}
            <CheckboxInput
                className="mx_IconizedContextMenu_selection"
                aria-hidden={true}
                tabIndex={-1}
                checked={active}
                onChange={noop}
            />
            {icon}
            <span className="mx_IconizedContextMenu_label">{label}</span>
        </MenuItemCheckbox>
    );
};

export const IconizedContextMenuOption: React.FC<IOptionProps> = ({
    label,
    className,
    icon,
    children,
    isDestructive,
    ...props
}) => {
    return (
        <MenuItem
            element="li"
            {...props}
            className={classNames(className, {
                mx_IconizedContextMenu_item: true,
                mx_IconizedContextMenu_itemDestructive: isDestructive,
            })}
            label={label}
        >
            {icon}
            <span className="mx_IconizedContextMenu_label">{label}</span>
            {children}
        </MenuItem>
    );
};

export const IconizedContextMenuOptionList: React.FC<IOptionListProps> = ({
    first,
    red,
    className,
    label,
    children,
}) => {
    const classes = classNames("mx_IconizedContextMenu_optionList", className, {
        mx_IconizedContextMenu_optionList_notFirst: !first,
        mx_IconizedContextMenu_optionList_red: red,
    });

    return (
        <div className={classes}>
            {label && (
                <div>
                    <span className="mx_IconizedContextMenu_optionList_label">{label}</span>
                </div>
            )}
            {children}
        </div>
    );
};

const IconizedContextMenu: React.FC<React.PropsWithChildren<IProps>> = ({ className, children, header, ...props }) => {
    const classes = classNames("mx_IconizedContextMenu", className);

    return (
        <ContextMenu chevronFace={ChevronFace.None} {...props}>
            {header}
            <ul role="none" className={classes}>
                {children}
            </ul>
        </ContextMenu>
    );
};

export default IconizedContextMenu;
