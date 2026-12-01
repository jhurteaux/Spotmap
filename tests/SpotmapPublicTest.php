<?php

class SpotmapPublicTest extends WP_Ajax_UnitTestCase
{
    private static Spotmap_Public $public;

    public static function setUpBeforeClass(): void
    {
        parent::setUpBeforeClass();
        require_once dirname(__DIR__) . '/public/class-spotmap-public.php';
        require_once dirname(__DIR__) . '/admin/class-spotmap-admin.php';
        self::$public = new Spotmap_Public();
    }

    protected function setUp(): void
    {
        parent::setUp();
    }

    // --- get_positions (AJAX handler) ---

    /**
     * Capture the JSON sent by wp_send_json before it calls wp_die.
     *
     * WP_Ajax_UnitTestCase's dieHandler calls ob_get_clean() and stores output
     * in $this->_last_response, then throws WPAjaxDieContinueException.
     */
    private function capture_positions(): array
    {
        $this->_last_response = '';
        ob_start();
        try {
            self::$public->get_positions();
        } catch (\WPDieException $e) {
            // dieHandler already cleaned the buffer into $this->_last_response.
        }
        return json_decode($this->_last_response, true) ?? [];
    }

    public function test_get_positions_returns_empty_when_no_feeds_in_post(): void
    {
        $_POST = [];

        $data = $this->capture_positions();

        $this->assertFalse($data['error']);
        $this->assertTrue($data['empty']);
    }

    public function test_get_positions_returns_error_for_unknown_feed(): void
    {
        $_POST = [ 'feeds' => [ 'nonexistent-feed' ] ];

        $data = $this->capture_positions();

        $this->assertTrue($data['error']);
    }

    public function test_get_positions_returns_points_for_known_feed(): void
    {
        // Insert a point so the feed exists in the DB.
        $db = new Spotmap_Database();
        $db->insert_point([
            'feedName'       => 'ajax-test-feed',
            'feedId'         => 'fid-ajax',
            'messageType'    => 'OK',
            'unixTime'       => 1700002000,
            'latitude'       => 47.0,
            'longitude'      => 8.0,
            'modelId'        => 'SPOT-X',
            'messengerName'  => 'Device',
            'messageContent' => '',
        ]);

        $_POST = [ 'feeds' => [ 'ajax-test-feed' ] ];

        $data = $this->capture_positions();

        $this->assertIsArray($data);
        $this->assertNotEmpty($data);
    }

    // --- parse_gpx_tracks ---

    /**
     * Test that GPX tracks are parsed with correct property names.
     *
     * This is a regression test for issue #242: GPX track popup titles showed
     * "undefined" because the shortcode parser was using 'title' instead of 'name'.
     */
    public function test_parse_gpx_tracks_creates_name_property(): void
    {
        $result = self::$public->parse_gpx_tracks(
            [ 'https://example.com/track1.gpx' ],
            [ 'My Track 1' ],
            [ '#FF0000' ]
        );

        $this->assertCount( 1, $result );
        $this->assertArrayHasKey( 'name', $result[0] );
        $this->assertArrayHasKey( 'url', $result[0] );
        $this->assertArrayHasKey( 'color', $result[0] );
        $this->assertEquals( 'My Track 1', $result[0]['name'] );
        $this->assertEquals( 'https://example.com/track1.gpx', $result[0]['url'] );
        $this->assertEquals( '#FF0000', $result[0]['color'] );
    }

    public function test_parse_gpx_tracks_returns_empty_array_when_no_urls(): void
    {
        $result = self::$public->parse_gpx_tracks( [], [], [] );

        $this->assertIsArray( $result );
        $this->assertEmpty( $result );
    }

    public function test_parse_gpx_tracks_fills_missing_names_with_default(): void
    {
        $result = self::$public->parse_gpx_tracks(
            [ 'https://example.com/track1.gpx', 'https://example.com/track2.gpx' ],
            [],
            [ '#FF0000', '#00FF00' ]
        );

        $this->assertCount( 2, $result );
        $this->assertEquals( 'GPX', $result[0]['name'] );
        $this->assertEquals( 'GPX', $result[1]['name'] );
    }

    public function test_parse_gpx_tracks_fills_missing_names_by_repeating_first(): void
    {
        $result = self::$public->parse_gpx_tracks(
            [ 'https://example.com/track1.gpx', 'https://example.com/track2.gpx', 'https://example.com/track3.gpx' ],
            [ 'Track A' ],
            [ '#FF0000', '#00FF00', '#0000FF' ]
        );

        $this->assertCount( 3, $result );
        $this->assertEquals( 'Track A', $result[0]['name'] );
        $this->assertEquals( 'Track A', $result[1]['name'] );
        $this->assertEquals( 'Track A', $result[2]['name'] );
    }

    public function test_parse_gpx_tracks_cycles_colors_when_missing(): void
    {
        $result = self::$public->parse_gpx_tracks(
            [ 'https://example.com/track1.gpx', 'https://example.com/track2.gpx', 'https://example.com/track3.gpx' ],
            [ 'Track 1', 'Track 2', 'Track 3' ],
            [ '#FF0000' ]
        );

        $this->assertCount( 3, $result );
        $this->assertEquals( '#FF0000', $result[0]['color'] );
        $this->assertEquals( '#FF0000', $result[1]['color'] );
        $this->assertEquals( '#FF0000', $result[2]['color'] );
    }

    public function test_parse_gpx_tracks_cycles_colors_with_multiple_colors(): void
    {
        $result = self::$public->parse_gpx_tracks(
            [ 'https://example.com/track1.gpx', 'https://example.com/track2.gpx', 'https://example.com/track3.gpx', 'https://example.com/track4.gpx' ],
            [ 'T1', 'T2', 'T3', 'T4' ],
            [ '#FF0000', '#00FF00' ]
        );

        $this->assertCount( 4, $result );
        $this->assertEquals( '#FF0000', $result[0]['color'] );
        $this->assertEquals( '#00FF00', $result[1]['color'] );
        $this->assertEquals( '#FF0000', $result[2]['color'] );
        $this->assertEquals( '#00FF00', $result[3]['color'] );
    }
}
