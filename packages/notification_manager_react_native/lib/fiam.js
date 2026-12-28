"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationManagerFIAM = void 0;
const notification_manager_protocol_1 = require("notification-manager-protocol");
const EVENT_NAME = /^[A-Za-z0-9_.-]{1,100}$/;
/**
 * Firebase In-App Messaging facade. Separate from the NotificationManager custom in-app
 * UI: FIAM campaigns are composed in the Firebase console and rendered by the
 * Firebase SDK, and this class only forwards FIAM controls and (when the
 * backend provides them) lifecycle events onto the NotificationManager event bus.
 */
class NotificationManagerFIAM {
    constructor(options) {
        this.options = options;
        this.backend = null;
        this.unsubscribe = null;
        if (options.backend)
            this.attach(options.backend);
    }
    get isAvailable() {
        return this.backend !== null;
    }
    attach(backend) {
        if (this.backend)
            return;
        this.backend = backend;
        if (backend.events) {
            try {
                this.unsubscribe = backend.events((event) => this.forward(event));
            }
            catch {
                this.unsubscribe = null;
            }
        }
    }
    detach() {
        const backend = this.backend;
        this.backend = null;
        if (this.unsubscribe) {
            try {
                this.unsubscribe();
            }
            catch {
                // Ignore listener teardown failures.
            }
            this.unsubscribe = null;
        }
        if (backend) {
            try {
                void Promise.resolve(backend.dispose()).catch(() => { });
            }
            catch {
                // Ignore disposal failures while tearing down.
            }
        }
    }
    /**
     * Sends a contextual trigger to Firebase In-App Messaging. The name must be
     * 1-100 characters of `[A-Za-z0-9_.-]`. Returns false when Firebase is not
     * available or rejects the trigger; emits `fiam_trigger_sent` on success.
     */
    async triggerEvent(eventName) {
        if (!EVENT_NAME.test(eventName)) {
            this.emitError('trigger', 'invalid_event_name');
            return false;
        }
        const backend = this.backend;
        if (!backend) {
            this.emitError('trigger', 'fiam_unavailable');
            return false;
        }
        try {
            await backend.triggerEvent(eventName);
            this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.fiamTriggerSent, {
                attributes: { event_name: eventName },
            });
            return true;
        }
        catch (error) {
            this.emitError('trigger', this.errorCode(error));
            return false;
        }
    }
    async setMessagesSuppressed(suppressed) {
        const backend = this.backend;
        if (!backend) {
            this.emitError('suppress', 'fiam_unavailable');
            return false;
        }
        try {
            await backend.setMessagesSuppressed(suppressed);
            return true;
        }
        catch (error) {
            this.emitError('suppress', this.errorCode(error));
            return false;
        }
    }
    async setAutomaticDataCollectionEnabled(enabled) {
        const backend = this.backend;
        if (!backend) {
            this.emitError('auto_data_collection', 'fiam_unavailable');
            return false;
        }
        try {
            await backend.setAutomaticDataCollectionEnabled(enabled);
            return true;
        }
        catch (error) {
            this.emitError('auto_data_collection', this.errorCode(error));
            return false;
        }
    }
    forward(event) {
        const attributes = {
            source: 'fiam',
        };
        if (event.campaignId)
            attributes.campaign_id = event.campaignId;
        if (event.isTestMessage)
            attributes.test_message = true;
        switch (event.type) {
            case 'impression':
                this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageImpression, { attributes });
                break;
            case 'clicked':
                this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageClicked, {
                    attributes: {
                        ...attributes,
                        ...(event.actionUrl ? { has_action_url: true } : {}),
                    },
                });
                break;
            case 'dismissed':
                this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageDismissed, {
                    attributes: {
                        ...attributes,
                        ...(event.dismissType ? { reason: event.dismissType } : {}),
                    },
                });
                break;
            case 'display_error':
                this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageDisplayError, {
                    attributes: {
                        ...attributes,
                        source: 'fiam',
                        ...(event.errorMessage ? { error_type: event.errorMessage } : {}),
                    },
                });
                break;
        }
    }
    emitError(stage, code) {
        this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationDeliveryError, {
            attributes: { stage, error_code: code },
        });
    }
    errorCode(error) {
        if (error && typeof error === 'object' && 'code' in error) {
            const code = error.code;
            if (typeof code === 'string' && code.length > 0)
                return code;
        }
        return error instanceof Error ? error.name : typeof error;
    }
}
exports.NotificationManagerFIAM = NotificationManagerFIAM;
