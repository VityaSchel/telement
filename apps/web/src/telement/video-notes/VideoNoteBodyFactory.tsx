/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useRef, useState } from "react";
import { VideoNoteBodyView, VideoNoteSlotView } from "@element-hq/web-shared-components";

import { type IBodyProps } from "../../components/views/messages/IBodyProps";
import { useMediaVisible } from "../../hooks/useMediaVisible";
import { useTypedEventEmitterState } from "../../hooks/useEventEmitter";
import { VideoNoteBodyViewModel } from "../../viewmodels/telement/message-body/VideoNoteBodyViewModel";
import { MessagePlayer, MessagePlayerEvent } from "../player/MessagePlayer";
import { holdVideoNote, releaseVideoNote, setVideoNoteAnchor } from "../player/VideoNoteTrack";

/**
 * The view model of a tile's note: the one the player plays, if it plays this message and the tile is the timeline's,
 * so that the note shows playing in it again once it is back, or a new one. It goes with the tile unless the player
 * plays it.
 */
function useVideoNoteViewModel(
    eventId: string | undefined,
    reusable: boolean,
    create: () => VideoNoteBodyViewModel,
): VideoNoteBodyViewModel {
    const take = (): VideoNoteBodyViewModel => {
        const playing = reusable ? MessagePlayer.instance.videoNoteFor(eventId) : undefined;
        return playing instanceof VideoNoteBodyViewModel ? playing : create();
    };
    const [vm, setVm] = useState(take);

    useEffect(() => {
        // React's strict mode runs this twice in development, the first cleanup having let go of the first one
        let current = vm;
        if (current.isDisposed) {
            current = take();
            setVm(current);
        }
        holdVideoNote(current);
        return () => releaseVideoNote(current, MessagePlayer.instance.videoNoteFor(current.event.getId()) === current);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- created once, as useCreateAutoDisposedViewModel does
    }, []);

    return vm;
}

/**
 * Renders the body of a round video note (MSC4546) in the timeline. While Telement's player plays it, the tile holds
 * its place, where the player's circle goes, so that it keeps playing in other chats.
 */
export function VideoNoteBodyFactory({
    mxEvent,
    mediaEventHelper,
    forExport,
    inhibitInteraction,
    maxImageHeight,
}: Readonly<
    Pick<IBodyProps, "mxEvent" | "mediaEventHelper" | "forExport" | "inhibitInteraction" | "maxImageHeight">
>): JSX.Element {
    const [mediaVisible, setMediaVisible] = useMediaVisible(mxEvent);
    const eventId = mxEvent.getId();

    const vm = useVideoNoteViewModel(
        eventId,
        maxImageHeight === undefined && !forExport && !inhibitInteraction,
        () =>
            new VideoNoteBodyViewModel({
                mxEvent,
                mediaEventHelper,
                forExport,
                inhibitInteraction,
                maxDiameter: maxImageHeight,
                mediaVisible,
                onPreviewClick: (): void => setMediaVisible(true),
            }),
    );

    useEffect(() => {
        vm.loadInitialMediaIfVisible();
    }, [vm]);

    useEffect(() => {
        vm.setEvent(mxEvent, mediaEventHelper);
    }, [mxEvent, mediaEventHelper, vm]);

    useEffect(() => {
        vm.setForExport(forExport);
    }, [forExport, vm]);

    useEffect(() => {
        vm.setInhibitInteraction(inhibitInteraction);
    }, [inhibitInteraction, vm]);

    useEffect(() => {
        vm.setMaxDiameter(maxImageHeight);
    }, [maxImageHeight, vm]);

    useEffect(() => {
        vm.setMediaVisible(mediaVisible);
    }, [mediaVisible, vm]);

    useEffect(() => {
        vm.setOnPreviewClick((): void => setMediaVisible(true));
    }, [setMediaVisible, vm]);

    const isPlayersNote = useCallback(() => MessagePlayer.instance.videoNoteFor(eventId) === vm, [eventId, vm]);
    const playedByPlayer = useTypedEventEmitterState(MessagePlayer.instance, MessagePlayerEvent.Update, isPlayersNote);

    const anchor = useRef<HTMLElement | null>(null);
    const onAnchor = useCallback((element: HTMLElement | null): void => {
        if (anchor.current) setVideoNoteAnchor(anchor.current, false);
        anchor.current = element;
        if (element) setVideoNoteAnchor(element, true);
    }, []);

    if (playedByPlayer) return <VideoNoteSlotView vm={vm} onAnchor={onAnchor} className="mx_VideoNoteBody" />;
    return <VideoNoteBodyView vm={vm} className="mx_VideoNoteBody" />;
}
