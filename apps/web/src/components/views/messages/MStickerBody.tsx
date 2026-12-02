/*
Copyright 2018-2024 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode } from "react";
import classNames from "classnames";

import { ImageBodyBaseInner } from "./MImageReplyBody";
import { BLURHASH_FIELD } from "../../../utils/image-media";
import IconsShowStickersSvg from "../../../../res/img/icons-show-stickers.svg";
import { type IBodyProps } from "./IBodyProps";
import { useMediaVisible } from "../../../hooks/useMediaVisible";
import AccessibleButton, { type ButtonEvent } from "../elements/AccessibleButton.tsx";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { mediaFromMxc } from "../../../customisations/Media";
import {
    isAnimatedSticker,
    stickerAnimation,
    stickerTimelineSize,
    watchStickerAnimation,
} from "../../../telement/stickers";
import { openStickerSheetForEvent } from "../../../telement/stickers/StickerPackSheet";

class MStickerBodyInner extends ImageBodyBaseInner {
    private stopWatchingAnimation?: () => void;

    // Telement: a sticker opens its pack's preview, as in Telegram, once the media preview setting lets it show
    protected onClick = (ev: ButtonEvent): void => {
        ev.preventDefault();
        if (!this.props.mediaVisible) {
            this.props.setMediaVisible(true);
            return;
        }
        if (this.props.forExport) return;
        openStickerSheetForEvent(MatrixClientPeg.safeGet(), this.props.mxEvent);
    };

    public componentDidMount(): void {
        super.componentDidMount();
        this.stopWatchingAnimation = watchStickerAnimation(() => this.forceUpdate());
    }

    public componentWillUnmount(): void {
        super.componentWillUnmount();
        this.stopWatchingAnimation?.();
    }

    // Telement: animated stickers loop, play while hovered, or stay still, as the loop setting and reduced motion say
    protected get autoplaysAnimation(): boolean {
        return stickerAnimation() === "loop";
    }

    protected get playsAnimationOnHover(): boolean {
        return stickerAnimation() === "hover";
    }

    protected get labelsAnimation(): boolean {
        return false;
    }

    // Telement: Telegram's 208px box for every sticker, whatever its info says, so its box is its own aspect
    protected thumbnailBox(width: number, height: number): { w: number; h: number; ratio: string } {
        const { w, h } = stickerTimelineSize(width, height);
        return { w, h, ratio: `${w}/${h}` };
    }

    // Telement: an animated sticker's still is the first frame it carries as its thumbnail, as Telement uploads one,
    // rather than the server's thumbnail of a small image, which is the image itself. A thumbnail that is the sticker
    // itself, as some clients send, isn't a still.
    protected get thumbnailIsStill(): boolean {
        const { url, info } = this.props.mxEvent.getContent();
        return !!info?.thumbnail_url && info.thumbnail_url !== url && isAnimatedSticker(info);
    }

    protected getThumbUrl(): string | null {
        const info = this.props.mxEvent.getContent().info;
        if (this.thumbnailIsStill) return mediaFromMxc(info.thumbnail_url).srcHttp;
        return super.getThumbUrl();
    }

    // MStickerBody doesn't need a wrapping `<a href=...>`, but it does need extra padding
    // which is added by mx_MStickerBody_wrapper
    protected wrapImage(contentUrl: string, children: React.ReactNode): JSX.Element {
        const content = <> {children} </>;
        // Telement: a video sticker's still is part of its video, which the message menu doesn't copy as a picture, and
        // its video has no text, so the button is named by the sticker's, as an image sticker is by its image's
        const className = classNames("mx_MStickerBody_wrapper", { mx_MStickerBody_video: this.isVideoSticker });
        const label = this.isVideoSticker ? this.props.mxEvent.getContent().body : undefined;
        if (this.props.mediaVisible) {
            return (
                <AccessibleButton className={className} onClick={this.onClick} aria-label={label}>
                    {content}
                </AccessibleButton>
            );
        }
        return <div className={className}>{content}</div>;
    }

    // Placeholder to show in place of the sticker image if img onLoad hasn't fired yet.
    protected getPlaceholder(width: number, height: number): ReactNode {
        if (this.props.mxEvent.getContent().info?.[BLURHASH_FIELD]) return super.getPlaceholder(width, height);
        return (
            <img
                aria-hidden
                alt=""
                className="mx_MStickerBody_placeholder"
                src={IconsShowStickersSvg}
                width="80"
                height="80"
                onMouseEnter={this.onImageEnter}
                onMouseLeave={this.onImageLeave}
            />
        );
    }
}

const MStickerBody: React.FC<IBodyProps> = (props) => {
    const [mediaVisible, setVisible] = useMediaVisible(props.mxEvent);
    return <MStickerBodyInner mediaVisible={mediaVisible} setMediaVisible={setVisible} {...props} />;
};

export default MStickerBody;
