import type { Bounds } from "@/lib/mapObjects/mapBounds";
import { type MapData, MapObjectType, type MinMapObject } from "@/lib/mapObjects/mapObjectTypes";
import { buildSpatialFilter as defaultBuildSpatialFilter } from "@/lib/server/api/spatialFilter";
import { query as dbQuery } from "@/lib/server/db/external/internalQuery";
import type { FeaturePermissionContext, PermittedPolygon } from "@/lib/services/user/checkPerm";
import { TTLCache } from "@isaacs/ttlcache";

export type MapObjectResponse<T> = {
	examined: number;
	data: T[];
	/** True when more objects matched than the request limit allows. No data is returned in that case. */
	limitReached?: boolean;
	/** Complete current result, including removals; replace even on an idle refresh. */
	snapshot?: boolean;
	revision?: string;
};

export abstract class MapObjectQuery<MapObject extends MapData, Filter> {
	protected abstract readonly type: MapObjectType;
	protected abstract readonly limit: number;

	abstract query(
		bounds: Bounds,
		filter: Filter | undefined,
		polygon: PermittedPolygon,
		since?: number,
		limit?: number,
		context?: FeaturePermissionContext,
		signal?: AbortSignal
	): Promise<MapObjectResponse<MinMapObject<MapObject>>>;

	abstract querySingle(
		id: string,
		thisFetch?: typeof fetch,
		signal?: AbortSignal
	): Promise<MinMapObject<MapObject>[]>;

	filter(
		data: MinMapObject<MapObject>,
		filter: Filter,
		polygon: PermittedPolygon,
		context?: FeaturePermissionContext
	): boolean {
		return true;
	}

	// When a permission context is given, strips sub-features/data the user can't see at this location.
	prepare(_data: MinMapObject<MapObject>, _context?: FeaturePermissionContext): void {}

	makeMapObject(data: MinMapObject<MapObject>): MapObject {
		return {
			type: this.type,
			mapId: this.type + "-" + data.id,
			...data
		} as MapObject;
	}

	public async getMultiple(
		bounds: Bounds,
		filter: Filter | undefined,
		polygon: PermittedPolygon,
		since?: number,
		limit?: number,
		context?: FeaturePermissionContext,
		signal?: AbortSignal
	): Promise<MapObjectResponse<MapObject>> {
		return this.finish(
			await this.query(bounds, filter, polygon, since, limit, context, signal),
			filter,
			polygon,
			context
		);
	}

	// Shared post-processing for individual queries and combined fort scans.
	public finish(
		result: MapObjectResponse<MinMapObject<MapObject>>,
		filter: Filter | undefined,
		polygon: PermittedPolygon,
		context?: FeaturePermissionContext
	): MapObjectResponse<MapObject> {
		if (result.limitReached) {
			return { ...result, data: [] };
		}

		for (const item of result.data) {
			this.prepare(item, context);
		}

		const data: MapObject[] = [];
		for (const item of result.data) {
			if (!filter || this.filter(item, filter, polygon, context)) {
				data.push(this.makeMapObject(item));
			}
		}

		return { ...result, data };
	}

	public async getSingle(
		id: string,
		thisFetch?: typeof fetch,
		context?: FeaturePermissionContext,
		signal?: AbortSignal
	) {
		const mapObjects = await this.querySingle(id, thisFetch, signal);
		if (!mapObjects.length || !mapObjects[0]) return;

		const mapObject = mapObjects[0];
		this.prepare(mapObject, context);
		return this.makeMapObject(mapObject);
	}
}

export abstract class DbMapObjectQuery<MapObject extends MapData, Filter> extends MapObjectQuery<
	MapObject,
	Filter
> {
	protected abstract readonly table: string;
	protected abstract readonly fields: string[];
	protected abstract readonly idColumn: string;
	protected readonly updatedColumn: string = "updated";
	protected readonly pointExpr: string = "Point(lon, lat)";
	protected readonly extraWhere: string[] = [];
	protected readonly joins: string = "";

	protected getFilterWhere(_filter: Filter | undefined): { sql: string; values: unknown[] } {
		return { sql: "", values: [] };
	}

	protected async executeQuery<T>(sql: string, values: unknown[]): Promise<T> {
		return await dbQuery<T>(sql, values);
	}

	protected buildSpatialFilter(
		polygon: PermittedPolygon,
		bounds: Bounds
	): { sql: string; values: unknown[] } {
		return defaultBuildSpatialFilter(polygon, bounds, this.pointExpr);
	}

	protected async getSelectFields(): Promise<string[]> {
		return this.fields;
	}

	protected buildSelectFrom(fields = this.fields): string {
		return `SELECT ${fields.join(",")} FROM ${this.table} ${this.joins}`;
	}

	protected buildLimitedQuery(
		whereSql: string,
		values: unknown[],
		actualLimit: number,
		fields = this.fields
	): { sql: string; values: unknown[] } {
		return {
			sql: this.buildSelectFrom(fields) + whereSql + ` LIMIT ${actualLimit + 1}`,
			values
		};
	}

	async query(
		bounds: Bounds,
		filter: Filter | undefined,
		polygon: PermittedPolygon,
		since?: number,
		limit?: number
	): Promise<MapObjectResponse<MinMapObject<MapObject>>> {
		const spatial = this.buildSpatialFilter(polygon, bounds);
		const filterWhere = this.getFilterWhere(filter);

		const whereClauses = [spatial.sql, ...this.extraWhere];
		if (filterWhere.sql) whereClauses.push(filterWhere.sql);

		const values = [...spatial.values, ...filterWhere.values];

		if (since !== undefined) {
			whereClauses.push(`${this.updatedColumn} > ?`);
			values.push(since);
		}

		const actualLimit = Math.min(limit ?? this.limit, this.limit);

		const whereSql = " WHERE " + whereClauses.join(" AND ");
		const fields = await this.getSelectFields();
		const limitedQuery = this.buildLimitedQuery(whereSql, values, actualLimit, fields);
		const result = await this.executeQuery<MinMapObject<MapObject>[]>(
			limitedQuery.sql,
			limitedQuery.values
		);

		if (result.length <= actualLimit) {
			return { data: result, examined: result.length };
		}

		return {
			data: [],
			examined: actualLimit,
			limitReached: true
		};
	}

	async querySingle(id: string): Promise<MinMapObject<MapObject>[]> {
		const whereClauses = [`${this.idColumn} = ?`, ...this.extraWhere];
		const fields = await this.getSelectFields();
		const sql = this.buildSelectFrom(fields) + " WHERE " + whereClauses.join(" AND ");

		return await this.executeQuery<MinMapObject<MapObject>[]>(sql, [id]);
	}
}

const fortImageColumns = new TTLCache<"images", Promise<Set<string>>>({ ttl: 60_000 });

export async function withFortImageColumn(
	table: "gym" | "pokestop",
	fields: string[],
	fallbackColumn?: string
) {
	let lookup = fortImageColumns.get("images");
	if (!lookup) {
		// Older Golbat databases lack this column. Recheck so an upgrade is picked up.
		lookup = dbQuery<{ table_name: string }[]>(`
			SELECT TABLE_NAME AS table_name
			FROM information_schema.COLUMNS
			WHERE TABLE_SCHEMA = DATABASE()
				AND TABLE_NAME IN ('gym', 'pokestop')
				AND COLUMN_NAME = 'images'
		`)
			.then((rows) => new Set(rows.map(({ table_name }) => table_name)))
			.catch(() => new Set<string>());
		fortImageColumns.set("images", lookup);
	}

	const tablesWithImages = await lookup;
	const column = tablesWithImages.has(table) ? `${table}.images AS raw_images` : fallbackColumn;
	return column ? [...fields, column] : fields;
}
