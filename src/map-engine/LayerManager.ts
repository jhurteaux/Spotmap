import type {
    SpotmapOptions,
    SpotmapLayers,
    FeedLayer,
    FeedStyle,
} from './types';
import { DEFAULT_COLOR, DEFAULT_GPX_COLOR } from './constants';
import { debug as debugLog, getColorDot } from './utils';

/**
 * Manages tile layers, overlays, feed layer groups, and the layer control.
 */
export class LayerManager {
    private readonly map: L.Map;
    private readonly options: SpotmapOptions;
    private readonly layers: SpotmapLayers;
    readonly layerControl: L.Control.Layers;
    private baseLayers: Array< L.TileLayer | L.TileLayer.WMS > = [];
    private overlayLayers: Array< L.TileLayer | L.TileLayer.WMS > = [];
    private readonly dbg: ( ...args: unknown[] ) => void;

    constructor(
        map: L.Map,
        options: SpotmapOptions,
        layers: SpotmapLayers,
        debugEnabled = false
    ) {
        this.map = map;
        this.options = options;
        this.layers = layers;
        this.dbg = ( ...args ) => debugLog( debugEnabled, ...args );
        this.layerControl = L.control.layers(
            {},
            {},
            { hideSingleBase: true }
        );
    }

    /**
     * Add base tile layers from the maps option.
     */
    addBaseLayers(): void {
        if ( ! this.options.maps ) {
            return;
        }

        let firstAdded = false;

        for ( const mapName of this.options.maps ) {
            const config = spotmapjsobj.maps[ mapName ];
            if ( ! config ) {
                this.dbg(
                    `LayerManager: unknown map "${ mapName }" — skipped`
                );
                continue;
            }

            const layer = this.createTileLayer( config );
            this.layerControl.addBaseLayer( layer, config.label );
            this.baseLayers.push( layer );

            if ( ! firstAdded ) {
                layer.addTo( this.map );
                firstAdded = true;
            }
        }
    }

    /**
     * Swap base tile layers in-place without rebuilding the map.
     */
    updateBaseLayers( newMaps: string[], activeMap?: string ): void {
        for ( const layer of this.baseLayers ) {
            this.layerControl.removeLayer( layer );
            this.map.removeLayer( layer );
        }
        this.baseLayers = [];

        let activated = false;

        for ( const mapName of newMaps ) {
            const config = spotmapjsobj.maps[ mapName ];
            if ( ! config ) {
                continue;
            }

            const layer = this.createTileLayer( config );
            this.layerControl.addBaseLayer( layer, config.label );
            this.baseLayers.push( layer );

            const shouldActivate = activeMap
                ? mapName === activeMap
                : ! activated;
            if ( shouldActivate ) {
                layer.addTo( this.map );
                activated = true;
            }
        }

        // Fallback: activate first if activeMap wasn't found in the list
        if ( ! activated && this.baseLayers.length > 0 ) {
            this.baseLayers[ 0 ].addTo( this.map );
        }
    }

    /**
     * Add overlay tile layers from the mapOverlays option.
     */
    addOverlays(): void {
        if ( ! this.options.mapOverlays ) {
            return;
        }

        for ( const overlayName of this.options.mapOverlays ) {
            const config = spotmapjsobj.overlays[ overlayName ];
            if ( ! config ) {
                this.dbg(
                    `LayerManager: unknown overlay "${ overlayName }" — skipped`
                );
                continue;
            }

            const layer = this.createTileLayer( config );
            layer.addTo( this.map );
            this.layerControl.addOverlay( layer, config.label );
            this.overlayLayers.push( layer );
        }
    }

    /**
     * Swap overlay tile layers in-place without rebuilding the map.
     */
    updateOverlays( newOverlays: string[] ): void {
        for ( const layer of this.overlayLayers ) {
            this.layerControl.removeLayer( layer );
            this.map.removeLayer( layer );
        }
        this.overlayLayers = [];

        for ( const overlayName of newOverlays ) {
            const config = spotmapjsobj.overlays[ overlayName ];
            if ( ! config ) {
                continue;
            }

            const layer = this.createTileLayer( config );
            layer.addTo( this.map );
            this.layerControl.addOverlay( layer, config.label );
            this.overlayLayers.push( layer );
        }
    }

    private createTileLayer(
        config: import('./types').TileLayerConfig
    ): L.TileLayer | L.TileLayer.WMS {
        return config.wms
            ? L.tileLayer.wms( config.url, config.options as L.WMSOptions )
            : L.tileLayer( config.url, config.options as L.TileLayerOptions );
    }

    /**
     * Check if a feed layer already exists.
     */
    doesFeedExist( feedName: string ): boolean {
        return feedName in this.layers.feeds;
    }

    /**
     * Pre-create a feed's pane before initializing the layer.
     * This ensures the pane exists when markers/lines are created with it.
     */
    /**
     * Create separate panes for lines and markers of a feed.
     * Lines pane z-index: 401 + feedIndex (above GPX overlay-pane at 400)
     * Markers pane z-index: 501 + feedIndex (above lines)
     * Returns { linePaneId, markerPaneId }
     */
    createFeedPane( feedName: string, feedIndex: number ): { linePaneId: string; markerPaneId: string } {
        const sanitized = feedName.replace( /[^a-z0-9]/gi, '_' );
        const linePaneId = `spotmap-feed-pane-lines-${ sanitized }`;
        const markerPaneId = `spotmap-feed-pane-markers-${ sanitized }`;

        if ( ! this.map.getPane( linePaneId ) ) {
            const linePane = this.map.createPane( linePaneId );
            linePane.style.zIndex = String( 401 + feedIndex );
            this.dbg( `LayerManager: created pane "${ linePaneId }" (z-index ${ 401 + feedIndex })` );
        }

        if ( ! this.map.getPane( markerPaneId ) ) {
            const markerPane = this.map.createPane( markerPaneId );
            markerPane.style.zIndex = String( 501 + feedIndex );
            this.dbg( `LayerManager: created pane "${ markerPaneId }" (z-index ${ 501 + feedIndex })` );
        }

        return { linePaneId, markerPaneId };
    }

    /**
     * Initialize a new empty feed layer group.
     * Both lines and markers panes should already exist from createFeedPane().
     * Returns false if the feed already exists.
     */
    initFeedLayer( feedName: string, initialLine: L.Polyline, linePaneId: string, markerPaneId: string ): boolean {
        if ( this.doesFeedExist( feedName ) ) {
            return false;
        }

        // Use the lines pane for the featureGroup (lines will be added to it)
        const featureGroup = L.featureGroup( [], { pane: linePaneId } );
        featureGroup.addLayer( initialLine );

        this.layers.feeds[ feedName ] = {
            lines: [ initialLine ],
            markers: [],
            points: [],
            featureGroup,
            linePaneId,
            markerPaneId,
        };

        return true;
    }

    /**
     * Add a single feed to the map, respecting visibility and layer control.
     * Called immediately when a feed is created to maintain proper z-order.
     * Z-index is already set during pane creation, so this just adds to map/control.
     */
    addFeedToMap( feedName: string ): void {
        if ( ! ( feedName in this.layers.feeds ) ) {
            return;
        }

        const feed = this.layers.feeds[ feedName ];

        // Only add to map if not already there
        const isAlreadyOnMap = this.map.hasLayer( feed.featureGroup );
        if ( this.isFeedVisible( feedName ) && ! isAlreadyOnMap ) {
            feed.featureGroup.addTo( this.map );
            console.log( `addFeedToMap: added "${ feedName }" to map (visible)` );
        } else if ( isAlreadyOnMap ) {
            console.log( `addFeedToMap: "${ feedName }" already on map` );
        }

        // Ensure it's in layer control
        const color = this.getFeedColor( feedName );
        const label = `${ feedName } ${ getColorDot( color ) }`;
        this.layerControl.addOverlay( feed.featureGroup, label );
    }

    /**
     * Get the color for a feed from the styles config.
     */
    getFeedColor( feedName: string ): string {
        return this.options.styles[ feedName ]?.color ?? DEFAULT_COLOR;
    }

    /**
     * Get the color for a GPX track.
     */
    getGpxColor( gpxColor?: string ): string {
        return gpxColor ?? DEFAULT_GPX_COLOR;
    }

    /**
     * Get the splitLines value (in hours) for a feed, or false if disabled.
     */
    getFeedSplitLines( feedName: string ): number | false {
        const style: FeedStyle | undefined = this.options.styles[ feedName ];
        if ( ! style ) {
            return false;
        }
        if ( style.splitLinesEnabled === false ) {
            return false;
        }
        // Convert to number and treat 0 as disabled.
        const splitLines = Number( style.splitLines );
        return splitLines > 0 ? splitLines : false;
    }

    /**
     * Get the line width (px) for a feed's polylines.
     */
    getFeedLineWidth( feedName: string ): number {
        return this.options.styles[ feedName ]?.lineWidth ?? 2;
    }

    /**
     * Get the line opacity for a feed's polylines.
     */
    getFeedLineOpacity( feedName: string ): number {
        return this.options.styles[ feedName ]?.lineOpacity ?? 1.0;
    }

    /**
     * Whether a feed should be initially visible on the map.
     * Unset (undefined) defaults to visible.
     */
    isFeedVisible( feedName: string ): boolean {
        return this.options.styles[ feedName ]?.visible !== false;
    }

    /**
     * Get the feed layer data for a given feed name.
     */
    getFeedLayer( feedName: string ): FeedLayer | undefined {
        return this.layers.feeds[ feedName ];
    }
}
