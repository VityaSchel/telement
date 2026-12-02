/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect } from "react";
import { VideoNoteQuoteView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { type IBodyProps } from "../../components/views/messages/IBodyProps";
import { useMediaVisible } from "../../hooks/useMediaVisible";
import { VideoNoteQuoteViewModel } from "../../viewmodels/telement/message-body/VideoNoteQuoteViewModel";

/**
 * Renders a round video note (MSC4546) in a reply quote, in the timeline and in the composer's reply preview: the
 * note's still in a small circle and "Video message". Clicking it goes to the note, as clicking any quote does.
 */
export function VideoNoteQuoteFactory({
    mxEvent,
    mediaEventHelper,
}: Readonly<Pick<IBodyProps, "mxEvent" | "mediaEventHelper">>): JSX.Element {
    const [mediaVisible] = useMediaVisible(mxEvent);

    const vm = useCreateAutoDisposedViewModel(
        () => new VideoNoteQuoteViewModel({ mxEvent, mediaEventHelper, mediaVisible }),
    );

    useEffect(() => {
        void vm.loadThumbnail();
    }, [vm]);

    useEffect(() => {
        vm.setEvent(mxEvent, mediaEventHelper);
    }, [mxEvent, mediaEventHelper, vm]);

    useEffect(() => {
        vm.setMediaVisible(mediaVisible);
    }, [mediaVisible, vm]);

    return <VideoNoteQuoteView vm={vm} />;
}
