#define _GNU_SOURCE
#include <fcntl.h>
#include <linux/uinput.h>
#include <node_api.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>
#include <wayland-client.h>
#include "ext-data-control-v1.h"

struct keyboard {
    struct wl_display *display;
    struct wl_seat *seat;
    struct ext_data_control_manager_v1 *clipboard;
    struct ext_data_control_device_v1 *monitor;
    struct ext_data_control_offer_v1 *selection;
    struct ext_data_control_source_v1 *reset_source;
    int fd;
};

static void global(void *data, struct wl_registry *registry, uint32_t id,
                   const char *name, uint32_t version) {
    struct keyboard *kb = data;
    if (!strcmp(name, ext_data_control_manager_v1_interface.name))
        kb->clipboard = wl_registry_bind(registry, id, &ext_data_control_manager_v1_interface, 1);
    if (!kb->seat && !strcmp(name, wl_seat_interface.name))
        kb->seat = wl_registry_bind(registry, id, &wl_seat_interface, 1);
}

static void removed(void *data, struct wl_registry *registry, uint32_t id) {}
static const struct wl_registry_listener listener = { global, removed };

// Only watch the clipboard during a copy. Discard the initial selection so
// even two consecutive copies of the same item require a new offer.
typedef struct ext_data_control_device_v1 Monitor;
typedef struct ext_data_control_offer_v1 Offer;

static void selection(void *data, Monitor *monitor, Offer *offer) {
    struct keyboard *kb = data;
    if (kb->selection) ext_data_control_offer_v1_destroy(kb->selection);
    kb->selection = offer;
}

static void mime(void *data, Offer *offer, const char *type) {
    static char utf8[] = "text/plain;charset=utf-8";
    static char plain[] = "text/plain";
    static char legacy[] = "UTF8_STRING";
    if (!strcmp(type, utf8))
        ext_data_control_offer_v1_set_user_data(offer, utf8);
    else if (!strcmp(type, plain) && !ext_data_control_offer_v1_get_user_data(offer))
        ext_data_control_offer_v1_set_user_data(offer, plain);
    else if (!strcmp(type, legacy) && !ext_data_control_offer_v1_get_user_data(offer))
        ext_data_control_offer_v1_set_user_data(offer, legacy);
}

static void offered(void *data, Monitor *monitor, Offer *offer) {
    static const struct ext_data_control_offer_v1_listener listener = { mime };
    ext_data_control_offer_v1_add_listener(offer, &listener, NULL);
}

static void primary(void *data, Monitor *monitor, Offer *offer) {
    if (offer) ext_data_control_offer_v1_destroy(offer);
}

static void finished(void *data, Monitor *monitor) {
    struct keyboard *kb = data;
    selection(kb, monitor, NULL);
    if (monitor) ext_data_control_device_v1_destroy(monitor);
    kb->monitor = NULL;
}

static const struct ext_data_control_device_v1_listener events = {
    .data_offer = offered, .selection = selection, .primary_selection = primary, .finished = finished
};

static void disconnect_keyboard(void *data) {
    struct keyboard *kb = data;
    finished(kb, kb->monitor);
    if (kb->reset_source) ext_data_control_source_v1_destroy(kb->reset_source);
    if (kb->clipboard) ext_data_control_manager_v1_destroy(kb->clipboard);
    if (kb->seat) wl_seat_destroy(kb->seat);
    if (kb->display) wl_display_disconnect(kb->display);
    if (kb->fd >= 0) close(kb->fd);
    free(kb);
}

static int create_keyboard(struct keyboard *kb) {
    kb->fd = open("/dev/uinput", O_WRONLY | O_CLOEXEC);
    if (kb->fd < 0 || ioctl(kb->fd, UI_SET_EVBIT, EV_KEY) < 0) return -1;
    // Advertise the standard keys so libinput recognizes a keyboard.
    for (int key = KEY_ESC; key <= KEY_SPACE; key++)
        if (ioctl(kb->fd, UI_SET_KEYBIT, key) < 0) return -1;
    struct uinput_setup setup = {
        .id.bustype = BUS_VIRTUAL,
        .name = "Exiled Exchange 2 Copy"
    };
    if (ioctl(kb->fd, UI_DEV_SETUP, &setup) < 0) return -1;
    return ioctl(kb->fd, UI_DEV_CREATE);
}

static napi_value start(napi_env env, napi_callback_info info) {
    struct keyboard *kb;
    napi_get_cb_info(env, info, NULL, NULL, NULL, (void **)&kb);
    kb->monitor = ext_data_control_manager_v1_get_data_device(kb->clipboard, kb->seat);
    if (!kb->monitor) {
        napi_throw_error(env, NULL, "Cannot create Wayland clipboard monitor");
        return NULL;
    }
    ext_data_control_device_v1_add_listener(kb->monitor, &events, kb);
    if (wl_display_roundtrip(kb->display) < 0 || !kb->monitor)
        napi_throw_error(env, NULL, "Cannot monitor Wayland clipboard");
    return NULL;
}

static void send_marker(void *data, struct ext_data_control_source_v1 *source,
                        const char *mime_type, int fd) {
    static const char marker[] = "__EE2_FORCE_EMPTY__";
    (void)write(fd, marker, sizeof(marker) - 1);
    close(fd);
}

static void marker_cancelled(void *data, struct ext_data_control_source_v1 *source) {
    struct keyboard *kb = data;
    if (kb->reset_source == source) kb->reset_source = NULL;
    ext_data_control_source_v1_destroy(source);
}

static const struct ext_data_control_source_v1_listener marker_events = {
    .send = send_marker, .cancelled = marker_cancelled
};

static napi_value reset(napi_env env, napi_callback_info info) {
    struct keyboard *kb;
    napi_get_cb_info(env, info, NULL, NULL, NULL, (void **)&kb);
    // Match the Linux clipboard workaround by replacing the current selection
    // with text. Clearing it lets clipboard managers immediately restore it.
    struct ext_data_control_source_v1 *source =
        ext_data_control_manager_v1_create_data_source(kb->clipboard);
    if (!source) {
        napi_throw_error(env, NULL, "Cannot create Wayland clipboard source");
        return NULL;
    }
    struct ext_data_control_source_v1 *previous = kb->reset_source;
    kb->reset_source = source;
    ext_data_control_source_v1_add_listener(source, &marker_events, kb);
    ext_data_control_source_v1_offer(source, "text/plain;charset=utf-8");
    ext_data_control_device_v1_set_selection(kb->monitor, source);
    if (previous) ext_data_control_source_v1_destroy(previous);
    if (wl_display_roundtrip(kb->display) < 0 || !kb->monitor)
        napi_throw_error(env, NULL, "Cannot reset Wayland clipboard");
    selection(kb, kb->monitor, NULL);
    return NULL;
}

static napi_value copy_key(napi_env env, napi_callback_info info) {
    struct keyboard *kb;
    napi_value args[2];
    size_t argc = 2;
    bool ctrl, down;
    napi_get_cb_info(env, info, &argc, args, NULL, (void **)&kb);
    if (argc != 2 || napi_get_value_bool(env, args[0], &ctrl) != napi_ok ||
        napi_get_value_bool(env, args[1], &down) != napi_ok) {
        napi_throw_type_error(env, NULL, "Expected copy key and state");
        return NULL;
    }
    struct input_event events[] = {
        { .type = EV_KEY, .code = ctrl ? KEY_LEFTCTRL : KEY_C, .value = down },
        { .type = EV_SYN, .code = SYN_REPORT },
    };
    if (write(kb->fd, events, sizeof(events)) != sizeof(events))
        napi_throw_error(env, NULL, "Failed to send Ctrl+C through /dev/uinput");
    return NULL;
}

static napi_value receive(napi_env env, napi_callback_info info) {
    struct keyboard *kb;
    napi_get_cb_info(env, info, NULL, NULL, NULL, (void **)&kb);
    if (wl_display_roundtrip(kb->display) < 0 || !kb->monitor) {
        napi_throw_error(env, NULL, "Wayland clipboard disconnected");
        return NULL;
    }
    const char *type = kb->selection ? ext_data_control_offer_v1_get_user_data(kb->selection) : NULL;
    if (!type) return NULL;
    int pair[2];
    if (socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, pair) < 0) {
        napi_throw_error(env, NULL, "Cannot open Wayland clipboard socket");
        return NULL;
    }
    ext_data_control_offer_v1_receive(kb->selection, type, pair[1]);
    close(pair[1]);
    selection(kb, kb->monitor, NULL);
    wl_display_flush(kb->display);
    napi_value fd;
    napi_create_int32(env, pair[0], &fd);
    return fd;
}

static napi_value stop(napi_env env, napi_callback_info info) {
    struct keyboard *kb;
    napi_get_cb_info(env, info, NULL, NULL, NULL, (void **)&kb);
    finished(kb, kb->monitor);
    if (kb->reset_source) {
        ext_data_control_source_v1_destroy(kb->reset_source);
        kb->reset_source = NULL;
    }
    wl_display_flush(kb->display);
    return NULL;
}

NAPI_MODULE_INIT() {
    struct keyboard *kb = calloc(1, sizeof(*kb));
    if (!kb || !(kb->display = wl_display_connect(NULL))) {
        free(kb);
        napi_throw_error(env, NULL, "Cannot connect to Wayland");
        return NULL;
    }
    kb->fd = -1;
    struct wl_registry *registry = wl_display_get_registry(kb->display);
    wl_registry_add_listener(registry, &listener, kb);
    int result = wl_display_roundtrip(kb->display);
    wl_registry_destroy(registry);
    if (result < 0 || !kb->clipboard || !kb->seat) {
        disconnect_keyboard(kb);
        napi_throw_error(env, NULL, "Wayland data control protocol unavailable");
        return NULL;
    }
    if (create_keyboard(kb) < 0) {
        disconnect_keyboard(kb);
        napi_throw_error(env, NULL, "Cannot create copy keyboard. Check write access to /dev/uinput");
        return NULL;
    }
    napi_add_env_cleanup_hook(env, disconnect_keyboard, kb);
    napi_value fn;
    napi_create_function(env, "start", NAPI_AUTO_LENGTH, start, kb, &fn);
    napi_set_named_property(env, exports, "start", fn);
    napi_create_function(env, "reset", NAPI_AUTO_LENGTH, reset, kb, &fn);
    napi_set_named_property(env, exports, "reset", fn);
    napi_create_function(env, "copyKey", NAPI_AUTO_LENGTH, copy_key, kb, &fn);
    napi_set_named_property(env, exports, "copyKey", fn);
    napi_create_function(env, "receive", NAPI_AUTO_LENGTH, receive, kb, &fn);
    napi_set_named_property(env, exports, "receive", fn);
    napi_create_function(env, "stop", NAPI_AUTO_LENGTH, stop, kb, &fn);
    napi_set_named_property(env, exports, "stop", fn);
    return exports;
}
