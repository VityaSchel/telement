/*
Copyright 2018-2024 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode } from "react";
import classNames from "classnames";
import { type ImageContent } from "matrix-js-sdk/src/types";

import { ImageBodyBaseInner } from "./MImageReplyBody";
import { BLURHASH_FIELD } from "../../../utils/image-media";
import IconsShowStickersSvg from "../../../../res/img/icons-show-stickers.svg";
import { type IBodyProps } from "./IBodyProps";
import { useMediaVisible } from "../../../hooks/useMediaVisible";
import AccessibleButton, { type ButtonEvent } from "../elements/AccessibleButton.tsx";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { isAnimatedSticker, stickerStill } from "../../../telement/stickers/stickerAnimation";
import { stickerTimelineSize } from "../../../telement/stickers/stickerSize";
import { animationMode, watchAnimationMode } from "../../../telement/media/animationMode";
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
        this.stopWatchingAnimation = watchAnimationMode("Stickers.loopAnimated", () => this.forceUpdate());
    }

    public componentWillUnmount(): void {
        super.componentWillUnmount();
        this.stopWatchingAnimation?.();
    }

    // Telement: animated stickers loop, play while hovered, or stay still, as the loop setting and reduced motion say
    protected get autoplaysAnimation(): boolean {
        return animationMode("Stickers.loopAnimated") === "loop";
    }

    protected get playsAnimationOnHover(): boolean {
        return animationMode("Stickers.loopAnimated") === "hover";
    }

    protected get labelsAnimation(): boolean {
        return false;
    }

    // Telement: every sticker is scaled to fit Telegram's 208px box, even past the size its info gives
    protected thumbnailBox(width: number, height: number): { w: number; h: number; ratio: string } {
        const { w, h } = stickerTimelineSize(width, height);
        return { w, h, ratio: `${w}/${h}` };
    }

    // Telement: an animated sticker's still is the first frame it carries as its thumbnail (the server's thumbnail of a
    // small image is the animation itself)
    protected get thumbnailIsStill(): boolean {
        const content = this.props.mxEvent.getContent<ImageContent>();
        return !!content.info && !!stickerStill(content) && isAnimatedSticker(content.info);
    }

    // MStickerBody doesn't need a wrapping `<a href=...>`, but it does need extra padding
    // which is added by mx_MStickerBody_wrapper
    protected wrapImage(contentUrl: string, children: React.ReactNode): JSX.Element {
        const content = <> {children} </>;
        // Telement: mx_MStickerBody_video keeps the message menu from copying a video sticker as a picture; a video has
        // no alt text, so the button takes the sticker's body as its name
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
