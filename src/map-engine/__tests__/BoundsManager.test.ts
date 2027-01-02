import { afterEach, describe, expect, it, jest } from '@jest/globals';
import * as Leaflet from 'leaflet';
import { BoundsManager } from '../BoundsManager';
import type { SpotmapLayers } from '../types';

afterEach( () => {
    delete ( global as Record< string, unknown > ).L;
} );

describe( 'BoundsManager GPX bounds', () => {
    it( 'fits visible GPX tracks and feed points, and responds to visibility changes', () => {
        ( global as Record< string, unknown > ).L = Leaflet;
        const feed = Leaflet.featureGroup( [
            Leaflet.polyline( [
                [ 0, 0 ],
                [ 1, 1 ],
            ] ),
        ] );
        const first = Leaflet.featureGroup( [
            Leaflet.polyline( [
                [ 5, 5 ],
                [ 6, 6 ],
            ] ),
        ] );
        const second = Leaflet.featureGroup( [
            Leaflet.polyline( [
                [ 10, 10 ],
                [ 11, 11 ],
            ] ),
        ] );
        const visible = new Set< L.Layer >( [ feed, first ] );
        const map = {
            hasLayer: ( layer: L.Layer ) => visible.has( layer ),
            fitBounds: jest.fn(),
        } as unknown as L.Map;
        const layers: SpotmapLayers = {
            feeds: {
                feed: {
                    featureGroup: feed,
                    lines: [],
                    markers: [],
                    points: [],
                    linePaneId: '',
                    markerPaneId: '',
                },
            },
            gpx: [ { featureGroup: first }, { featureGroup: second } ],
        };
        const bounds = new BoundsManager( map, layers );

        expect( bounds.getBounds( 'all' ).toBBoxString() ).toBe( '0,0,6,6' );
        expect( bounds.getBounds( 'gpx' ).toBBoxString() ).toBe( '5,5,6,6' );
        visible.add( second );
        expect( bounds.getBounds( 'all' ).toBBoxString() ).toBe( '0,0,11,11' );
        expect( bounds.getBounds( 'gpx' ).toBBoxString() ).toBe( '5,5,11,11' );
        visible.delete( first );
        expect( bounds.getBounds( 'gpx' ).toBBoxString() ).toBe(
            '10,10,11,11'
        );
        expect( bounds.getBounds( 'feeds' ).toBBoxString() ).toBe( '0,0,1,1' );
    } );
} );
