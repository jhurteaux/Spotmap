import {
    describe,
    it,
    expect,
    jest,
    beforeEach,
    afterEach,
} from '@jest/globals';
import { BoundsManager } from '../BoundsManager';
import { LineManager } from '../LineManager';
import { MarkerManager } from '../MarkerManager';
import type { SpotmapOptions } from '../types';

// ---------------------------------------------------------------------------
// leaflet-easybutton adds itself as a side effect to the L global at import
// time — mock it so ButtonManager can be imported without errors.
// ---------------------------------------------------------------------------
jest.mock( 'leaflet-easybutton', () => ( {} ) );

const mockFullScreenAddTo = jest.fn();
const MockFullScreen = jest.fn().mockImplementation( () => ( {
    addTo: mockFullScreenAddTo,
} ) );
jest.mock( 'leaflet.fullscreen', () => ( {
    FullScreen: MockFullScreen,
    default: MockFullScreen,
} ) );

// ---------------------------------------------------------------------------
// Minimal Leaflet mock
// ---------------------------------------------------------------------------

type EventHandler = ( e?: unknown ) => void;

/** Creates a simple event emitter that also captures .on() calls. */
function createEventEmitter() {
    const listeners: Record< string, EventHandler[] > = {};
    return {
        on( event: string, handler: EventHandler ) {
            ( listeners[ event ] ??= [] ).push( handler );
            return this;
        },
        _fire( event: string, e?: unknown ) {
            listeners[ event ]?.forEach( ( h ) => h( e ) );
        },
    };
}

function invalidBounds() {
    return {
        isValid: () => false,
        extend: jest.fn().mockReturnThis(),
        toBBoxString: () => '0,0,0,0',
    };
}

let capturedGpxEmitters: ReturnType< typeof createEventEmitter >[];

function buildLeafletMock() {
    capturedGpxEmitters = [];

    const mockPane = Object.assign( document.createElement( 'div' ), {
        style: { zIndex: '' },
    } );

    const mockMap = {
        scrollWheelZoom: { enable: jest.fn(), disable: jest.fn() },
        once: jest.fn(),
        fitBounds: jest.fn(),
        setView: jest.fn(),
        hasLayer: jest.fn().mockReturnValue( true ),
        getContainer: jest
            .fn()
            .mockReturnValue( document.createElement( 'div' ) ),
        invalidateSize: jest.fn(),
        removeLayer: jest.fn(),
        remove: jest.fn(),
        attributionControl: { setPrefix: jest.fn() },
        createPane: jest.fn(),
        getPane: jest.fn().mockReturnValue( mockPane ),
    };

    const mockLayerControl = {
        addBaseLayer: jest.fn().mockReturnThis(),
        addOverlay: jest.fn().mockReturnThis(),
        removeLayer: jest.fn().mockReturnThis(),
        addTo: jest.fn().mockReturnThis(),
    };

    return {
        mockMap,
        L: {
            map: jest.fn().mockReturnValue( mockMap ),
            control: {
                layers: jest.fn().mockReturnValue( mockLayerControl ),
                scale: jest.fn().mockReturnValue( { addTo: jest.fn() } ),
            },
            Control: {},
            tileLayer: Object.assign(
                jest
                    .fn()
                    .mockReturnValue( { addTo: jest.fn().mockReturnThis() } ),
                {
                    wms: jest.fn().mockReturnValue( {
                        addTo: jest.fn().mockReturnThis(),
                    } ),
                }
            ),
            featureGroup: jest.fn().mockImplementation( () => ( {
                addLayer: jest.fn().mockReturnThis(),
                addTo: jest.fn().mockReturnThis(),
                getBounds: jest.fn().mockReturnValue( invalidBounds() ),
            } ) ),
            popup: jest.fn().mockImplementation( () => ( {
                setLatLng: jest.fn().mockReturnThis(),
                setContent: jest.fn().mockReturnThis(),
                openOn: jest.fn().mockReturnThis(),
                getElement: jest.fn(),
            } ) ),
            latLngBounds: jest.fn().mockImplementation( () => invalidBounds() ),
            GPX: jest.fn().mockImplementation( () => {
                const emitter = createEventEmitter();
                capturedGpxEmitters.push( emitter );
                return Object.assign( emitter, {
                    addTo: jest.fn().mockReturnThis(),
                    get_distance: jest.fn().mockReturnValue( 0 ),
                    get_moving_time: jest.fn().mockReturnValue( 0 ),
                    get_total_time: jest.fn().mockReturnValue( 0 ),
                    get_elevation_gain: jest.fn().mockReturnValue( 0 ),
                    get_elevation_loss: jest.fn().mockReturnValue( 0 ),
                    get_elevation_max: jest.fn().mockReturnValue( 0 ),
                    get_elevation_min: jest.fn().mockReturnValue( 0 ),
                    get_elevation_data: jest.fn().mockReturnValue( [] ),
                    get_moving_speed: jest.fn().mockReturnValue( 0 ),
                    get_duration_string: jest.fn().mockReturnValue( '' ),
                    m_to_km: jest.fn().mockReturnValue( 0 ),
                } );
            } ),
            BeautifyIcon: {
                icon: jest.fn().mockReturnValue( {} ),
            },
            easyBar: jest
                .fn()
                .mockReturnValue( { addTo: jest.fn().mockReturnThis() } ),
            easyButton: jest
                .fn()
                .mockReturnValue( { addTo: jest.fn().mockReturnThis() } ),
            polyline: jest
                .fn()
                .mockReturnValue( {
                    addTo: jest.fn().mockReturnThis(),
                    setText: jest.fn(),
                } ),
            canvas: jest.fn().mockReturnValue( {} ),
            svg: jest.fn().mockReturnValue( {} ),
        },
    };
}

function buildSpotmapjsobj() {
    return {
        ajaxUrl: 'http://localhost/wp-admin/admin-ajax.php',
        maps: {
            openstreetmap: {
                label: 'OpenStreetMap',
                url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
                options: {},
                wms: false,
            },
        },
        overlays: {},
        url: 'http://localhost/wp-content/plugins/spotmap/public/',
        feeds: [ 'timo' ],
        defaultValues: { color: 'blue', splitlines: '12' },
        marker: {},
    };
}

function mockFetch( data: unknown ) {
    global.fetch = jest.fn().mockResolvedValue( {
        ok: true,
        json: jest.fn().mockResolvedValue( data ),
    } ) as unknown as typeof fetch;
}

function makeOptions(
    overrides: Partial< SpotmapOptions > = {}
): SpotmapOptions {
    const el = document.createElement( 'div' );
    document.body.appendChild( el );
    return {
        mapElement: el,
        maps: [ 'openstreetmap' ],
        feeds: [ 'timo' ],
        gpx: [],
        styles: {},
        height: 500,
        mapcenter: 'all',
        filterPoints: 0,
        autoReload: false,
        debug: false,
        dateRange: { from: null, to: null },
        ...overrides,
    };
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach( () => {
    const { L } = buildLeafletMock();
    ( global as Record< string, unknown > ).L = L;
    ( global as Record< string, unknown > ).spotmapjsobj = buildSpotmapjsobj();
    MockFullScreen.mockClear();
    mockFullScreenAddTo.mockClear();
} );

afterEach( () => {
    delete ( global as Record< string, unknown > ).L;
    delete ( global as Record< string, unknown > ).spotmapjsobj;
    jest.restoreAllMocks();
} );

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe( 'Spotmap.initMap — error response handling', () => {
    it( 'resolves without throwing when AJAX returns an error response (regression: TypeError t is not iterable)', async () => {
        mockFetch( {
            error: true,
            title: 'timo not found in DB',
            message: "Change the 'devices' attribute of your Shortcode",
        } );
        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap( makeOptions() );
        await expect( s.initMap() ).resolves.toBeUndefined();
    } );

    it( 'calls fitBounds after GPX loaded event when feed returns an error (regression: no map tiles shown)', async () => {
        mockFetch( {
            error: true,
            title: 'timo not found in DB',
            message: "Change the 'devices' attribute of your Shortcode",
        } );

        const fitBoundsSpy = jest.spyOn( BoundsManager.prototype, 'fitBounds' );
        jest.spyOn( BoundsManager.prototype, 'getBounds' ).mockReturnValue( {
            ...invalidBounds(),
            isValid: () => true,
        } as unknown as L.LatLngBounds );

        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap(
            makeOptions( {
                gpx: [
                    {
                        url: 'http://example.com/track.gpx',
                        name: 'My Track',
                        visible: true,
                    },
                ],
            } )
        );

        await s.initMap();

        expect( fitBoundsSpy ).not.toHaveBeenCalled();
        capturedGpxEmitters[ 0 ]._fire( 'loaded' );
        await Promise.resolve();
        await Promise.resolve();

        expect( fitBoundsSpy ).toHaveBeenCalledWith( 'all' );
    } );
} );

describe( 'Spotmap.initMap — GPX bounds', () => {
    const tracks = [
        { url: 'https://example.com/first.gpx', name: 'Track' },
        { url: 'https://example.com/second.gpx', name: 'Track' },
    ];

    beforeEach( () => {
        jest.spyOn( BoundsManager.prototype, 'getBounds' ).mockReturnValue( {
            ...invalidBounds(),
            isValid: () => true,
        } as unknown as L.LatLngBounds );
    } );

    it( 'fits once after all tracks load, including tracks with the same name', async () => {
        mockFetch( { empty: true } );
        const fitBounds = jest.spyOn( BoundsManager.prototype, 'fitBounds' );
        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap( makeOptions( { gpx: tracks } ) );
        await s.initMap();

        expect( s.layers.gpx ).toHaveLength( 2 );
        expect( s.layers.gpx[ 0 ].featureGroup ).not.toBe(
            s.layers.gpx[ 1 ].featureGroup
        );
        capturedGpxEmitters[ 1 ]._fire( 'loaded' );
        await Promise.resolve();
        expect( fitBounds ).not.toHaveBeenCalled();
        capturedGpxEmitters[ 0 ]._fire( 'loaded' );
        await Promise.resolve();
        await Promise.resolve();
        expect( fitBounds ).toHaveBeenCalledTimes( 1 );
        expect( fitBounds ).toHaveBeenCalledWith( 'all' );
    } );

    it.each( [ 'all', 'gpx' ] as const )(
        'waits for GPX before fitting %s when feed points exist',
        async ( mapcenter ) => {
            mockFetch( [ { feed_name: 'timo' } ] );
            jest.spyOn(
                MarkerManager.prototype,
                'addPoint'
            ).mockImplementation( () => {} );
            jest.spyOn(
                LineManager.prototype,
                'addPointToLine'
            ).mockImplementation( () => {} );
            const fitBounds = jest.spyOn(
                BoundsManager.prototype,
                'fitBounds'
            );
            const { Spotmap } = await import( '../Spotmap' );
            const s = new Spotmap( makeOptions( { gpx: tracks, mapcenter } ) );
            await s.initMap();
            expect( fitBounds ).not.toHaveBeenCalled();
            capturedGpxEmitters.forEach( ( emitter ) =>
                emitter._fire( 'loaded' )
            );
            await Promise.resolve();
            await Promise.resolve();
            expect( fitBounds ).toHaveBeenCalledTimes( 1 );
            expect( fitBounds ).toHaveBeenCalledWith( mapcenter );
        }
    );

    it( 'fits the feed immediately when GPX is not part of the selected view', async () => {
        mockFetch( [ { feed_name: 'timo' } ] );
        jest.spyOn( MarkerManager.prototype, 'addPoint' ).mockImplementation(
            () => {}
        );
        jest.spyOn( LineManager.prototype, 'addPointToLine' ).mockImplementation(
            () => {}
        );
        const fitBounds = jest.spyOn( BoundsManager.prototype, 'fitBounds' );
        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap(
            makeOptions( { gpx: tracks, mapcenter: 'feeds' } )
        );
        await s.initMap();
        expect( fitBounds ).toHaveBeenCalledTimes( 1 );
        expect( fitBounds ).toHaveBeenCalledWith( 'feeds' );
        capturedGpxEmitters.forEach( ( emitter ) => emitter._fire( 'loaded' ) );
        await Promise.resolve();
        await Promise.resolve();
        expect( fitBounds ).toHaveBeenCalledTimes( 1 );
    } );

    it( 'shows the empty state when no feed points or visible tracks remain', async () => {
        mockFetch( { empty: true } );
        jest.spyOn( BoundsManager.prototype, 'getBounds' ).mockReturnValue(
            invalidBounds() as unknown as L.LatLngBounds
        );
        const error = jest.spyOn( console, 'error' ).mockImplementation( () => {} );
        const fitBounds = jest.spyOn( BoundsManager.prototype, 'fitBounds' );
        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap( makeOptions( { gpx: [ tracks[ 0 ] ] } ) );
        await s.initMap();
        capturedGpxEmitters[ 0 ]._fire( 'error', { err: 'failed' } );
        await Promise.resolve();
        await Promise.resolve();
        expect( error ).toHaveBeenCalledTimes( 1 );
        expect( fitBounds ).not.toHaveBeenCalled();
        expect( s.map.setView ).toHaveBeenCalledWith(
            [ 0, 0 ],
            12,
            { animate: false }
        );
    } );

    it( 'reports failed tracks and fits the tracks that did load', async () => {
        mockFetch( { empty: true } );
        const error = jest
            .spyOn( console, 'error' )
            .mockImplementation( () => {} );
        const fitBounds = jest.spyOn( BoundsManager.prototype, 'fitBounds' );
        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap( makeOptions( { gpx: tracks } ) );
        await s.initMap();
        capturedGpxEmitters[ 0 ]._fire( 'error', { err: 'failed' } );
        expect( error ).toHaveBeenCalledWith(
            'Spotmap: failed to load GPX track:',
            tracks[ 0 ].url,
            'failed'
        );
        expect( fitBounds ).not.toHaveBeenCalled();
        capturedGpxEmitters[ 1 ]._fire( 'loaded' );
        await Promise.resolve();
        await Promise.resolve();
        expect( fitBounds ).toHaveBeenCalledTimes( 1 );
    } );

    it( 'does not fit after the map is destroyed', async () => {
        mockFetch( { empty: true } );
        const fitBounds = jest.spyOn( BoundsManager.prototype, 'fitBounds' );
        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap( makeOptions( { gpx: tracks } ) );
        await s.initMap();
        s.destroy();
        capturedGpxEmitters.forEach( ( emitter ) => emitter._fire( 'loaded' ) );
        await Promise.resolve();
        await Promise.resolve();
        expect( fitBounds ).not.toHaveBeenCalled();
    } );
} );

describe( 'Spotmap.initMap — fullscreen button', () => {
    beforeEach( () => {
        mockFetch( { error: true, title: 'no feed', message: '' } );
    } );

    it( 'adds the fullscreen control by default', async () => {
        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap( makeOptions() );
        await s.initMap();
        expect( MockFullScreen ).toHaveBeenCalledTimes( 1 );
        expect( mockFullScreenAddTo ).toHaveBeenCalledTimes( 1 );
    } );

    it( 'adds the fullscreen control when fullscreenButton is true', async () => {
        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap( makeOptions( { fullscreenButton: true } ) );
        await s.initMap();
        expect( MockFullScreen ).toHaveBeenCalledTimes( 1 );
    } );

    it( 'omits the fullscreen control when fullscreenButton is false', async () => {
        const { Spotmap } = await import( '../Spotmap' );
        const s = new Spotmap( makeOptions( { fullscreenButton: false } ) );
        await s.initMap();
        expect( MockFullScreen ).not.toHaveBeenCalled();
    } );
} );
