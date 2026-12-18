# Running the Tamil Nadu OSM extraction (local machine)
1. `sudo apt install osmium-tool` (macOS: `brew install osmium-tool`; Windows: use WSL)
2. `pip install geopandas pyogrio shapely pandas`
3. `python scripts/extract_tn_boundary.py`   # makes data/geospatial/tn_*.geojson from the KMZ
4. `python scripts/process_osm.py --pbf /full/path/to/southern-zone-261214.osm.pbf`
Outputs: data/processed/osm/tn.osm.pbf, tn_<layer>.geojson, osm_extraction_summary.json/.md
The script hashes the source PBF before and after to prove it was not modified.
