# Custom Moodle image — replaces bitnami/moodle, which Bitnami discontinued
# from the free tier in August 2025 (only available via paid Bitnami Secure
# Images now). This builds Moodle from the official Moodle HQ source on top
# of Moodle HQ's own PHP+Apache base image, so it isn't tied to Bitnami at all.
#
# Build with:  docker compose build moodle
FROM moodlehq/moodle-php-apache:8.2

ARG MOODLE_COMMIT=0837868db2e9781436f38110ba45071d86e1f06c

# Pull Moodle core straight from the official Moodle git repo, pinned to a
# exact reviewed commit so rebuilding later cannot silently change Moodle.
RUN rm -rf /var/www/html/* \
    && git init /var/www/html \
    && git config --global --add safe.directory /var/www/html \
    && git -C /var/www/html remote add origin https://github.com/moodle/moodle.git \
    && git -C /var/www/html fetch --depth 1 origin ${MOODLE_COMMIT} \
    && git -C /var/www/html checkout --detach FETCH_HEAD \
    && test "$(git -C /var/www/html rev-parse HEAD)" = "${MOODLE_COMMIT}" \
    && chown -R www-data:www-data /var/www/html

# moodledata must live outside the webroot — mounted as a volume in docker-compose.yml
RUN mkdir -p /var/www/moodledata && chown -R www-data:www-data /var/www/moodledata

EXPOSE 80
